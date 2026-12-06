import { beforeEach, describe, expect, it } from 'vitest'
import { createTestServer } from '../../testing'
import { playDispatchingDemo } from './demoScenario'
import { call } from '../../testing'

describe('Dispatching demo scenario', () => {
  beforeEach(() => {})
  it('plays every stage of tours and bons', async () => {
    const server = createTestServer()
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
    expect(
      server.db.unitaryBons
        .all()
        .map((b) => b.status)
        .sort()
    ).toEqual(['cancelled', 'confirmed', 'issued'])
  })
})
