import { beforeEach, describe, expect, it } from 'vitest'
import { createTestServer } from '../../testing'
import { playDispatchingDemo } from './demoScenario'
import { call } from '../../testing'
import { addDays, todayIso } from '@/utils/date'

describe('Dispatching demo scenario', () => {
  beforeEach(() => {})
  it('plays every stage of tours and bons', async () => {
    const server = createTestServer({ demoOnly: true })
    await playDispatchingDemo(server)
    const listed = await call(server, 'get', '/dispatching/tours', { as: 'DSP001' })
    const tours = (listed.data.data as { items: { no: string; status: string }[] }).items.map(
      (t) => [t.no, t.status]
    )
    expect(Object.fromEntries(tours)).toEqual({
      'TOU-0001': 'entry',
      'TOU-0002': 'dispatched',
      'TOU-0003': 'validated',
      'TOU-0004': 'confirmed'
    })
    expect(server.db.tours.all().length).toBeGreaterThanOrEqual(4)
    // A new tour can be built from the demo: free tractors, tankers and drivers, and a short list of orders.
    const options = (
      await call(server, 'get', '/dispatching/tours/options', {
        as: 'DSP001',
        query: { loadingDate: addDays(todayIso(), 20) }
      })
    ).data.data as {
      vehicles: { no: string; tanker: boolean; motorized: boolean }[]
      drivers: unknown[]
      requests: unknown[]
    }
    // Room for a long series of tests: fifteen tankers, tractors and drivers stay free.
    expect(options.vehicles.filter((v) => v.tanker).length).toBeGreaterThanOrEqual(15)
    expect(options.vehicles.filter((v) => v.motorized).length).toBeGreaterThanOrEqual(15)
    expect(options.drivers.length).toBeGreaterThanOrEqual(15)
    expect(options.requests.length).toBeLessThanOrEqual(12)
    expect(
      server.db.unitaryBons
        .all()
        .map((b) => b.status)
        .sort()
    ).toEqual(['cancelled'])
  })
})
