import httpClient from '@/core/api/httpClient'
import type { SingleResponse } from '@/types/api-response.types'
import type { BonPrintApi } from '../types/print.types'

/** The bons of a tour (or one bon, with « N° Bon ») with what their paper documents need. */
export const printApi = {
  bons: (filter: { tourNo?: string; no?: string }) =>
    httpClient
      .get<SingleResponse<BonPrintApi[]>>('/dispatching/bons/print', { params: filter })
      .then((response) => response.data.data)
}
