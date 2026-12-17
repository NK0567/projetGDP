import { vi } from 'vitest'
import { DEMO_REFERENCE_DATE } from './clock'
import { createMockServer, type MockServer } from './index'
import type { RawMockRequest } from './http/router'
import { testOnlyRequests } from './fixtures/planning/deliveryRequests'

/** Fresh in-memory backend for specs, pinned to the demo reference date. */
export function createTestServer(options: { demoOnly?: boolean } = {}): MockServer {
  vi.setSystemTime(new Date(`${DEMO_REFERENCE_DATE}T10:00:00`))
  localStorage.clear()
  const server = createMockServer({ seedVersion: 1, dayOffset: 0 })
  if (!options.demoOnly) {
    // The demonstration is kept light; the specs of the API still need orders and a tour to play with.
    for (const row of testOnlyRequests()) server.db.deliveryRequests.insert(row)
    server.db.tours.update('TOU-0001', {
      description: 'Tournée Analamanga, gazole et super',
      requestNos: ['DL-2026-0020', 'DL-2026-0021', 'DL-2026-0035'],
      vehicles: [
        {
          vehicleNo: 'VEH-004',
          trailerNo: 'VEH-021',
          driverNo: 'UCT-013',
          routeTemplateNo: 'TNR-ATS',
          departureTime: '06:00'
        }
      ]
    })
  }
  return server
}

export interface CallOptions {
  as?: string
  body?: unknown
  query?: Record<string, unknown>
  language?: 'fr' | 'en'
}

export async function call(
  server: MockServer,
  method: RawMockRequest['method'],
  path: string,
  options: CallOptions = {}
) {
  const response = await server.router.handle({
    method,
    path,
    query: options.query ?? {},
    body: options.body ?? null,
    authorization: options.as ? `Bearer mock.${options.as}` : undefined,
    language: options.language ?? 'en'
  })
  return response as { status: number; data: { success: boolean; message: string; data: unknown } }
}
