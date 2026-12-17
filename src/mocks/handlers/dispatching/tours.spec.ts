import { beforeEach, describe, expect, it } from 'vitest'
import type { TourApi } from '@/modules/dispatching/tours/types/tour.types'
import { seedAudit } from '../../fixtures/seedAudit'
import { todayIso } from '@/utils/date'
import { call, createTestServer } from '../../testing'
import type { MockServer } from '../../index'

let server: MockServer

beforeEach(() => {
  server = createTestServer()
  // The demo tour of the seed would hold the trucks these cases use.
  for (const row of server.db.tours.all()) server.db.tours.remove(row.no)
})

const BASE = '/dispatching/tours'
const send = (
  method: 'post' | 'patch' | 'put',
  url: string,
  body: Record<string, unknown>,
  as = 'DSP001'
) => call(server, method, url, { as, body, language: 'en' })

/* The tankers are trailers: each comes behind a free tractor. */
const TRACTOR: Record<string, string> = {
  'VEH-021': 'VEH-004',
  'VEH-023': 'VEH-006',
  'VEH-024': 'VEH-009',
  'VEH-020': 'VEH-010'
}
const header = (vehicles: string[]) => ({
  depotSiteNo: 'DEP-ALR',
  loadingDate: '2026-09-06',
  validUntil: '2026-09-07',
  region: 'Analamanga',
  requestNos: ['DL-2026-0004', 'DL-2026-0020', 'DL-2026-0021'],
  vehicles: vehicles.map((trailerNo) => ({
    vehicleNo: TRACTOR[trailerNo]!,
    trailerNo,
    driverNo: null
  }))
})

async function create(vehicles = ['VEH-021', 'VEH-023']) {
  const created = await send('post', BASE, header(vehicles))
  expect(created.status).toBe(200)
  return created.data.data as TourApi
}

describe('vehicles and drivers offered for a new tour', () => {
  type Offered = {
    vehicles: { no: string; compartments: { volumeL: number }[] }[]
    drivers: { no: string }[]
  }
  const offered = async (query: Record<string, string> = {}) =>
    (await call(server, 'get', `${BASE}/options`, { as: 'DSP001', query })).data.data as Offered

  it('no longer offers the vehicles and the driver of a tour that is not over', async () => {
    const before = await offered()
    const driverNo = before.drivers[0]!.no
    expect(before.vehicles.some((v) => v.no === 'VEH-021')).toBe(true)
    const created = await send('post', BASE, {
      ...header(['VEH-021']),
      vehicles: [{ ...header(['VEH-021']).vehicles[0]!, driverNo }]
    })
    expect(created.status).toBe(200)
    const after = await offered()
    expect(after.vehicles.some((v) => v.no === 'VEH-021' || v.no === 'VEH-004')).toBe(false)
    expect(after.drivers.some((d) => d.no === driverNo)).toBe(false)
    // The tour itself keeps its own, so that it can be edited.
    const own = await offered({ except: (created.data.data as TourApi).no })
    expect(own.vehicles.some((v) => v.no === 'VEH-021')).toBe(true)
    expect(own.drivers.some((d) => d.no === driverNo)).toBe(true)
    // A second tour cannot take them either.
    const twice = await send('post', BASE, header(['VEH-021']))
    expect(twice.status).toBe(409)
  })

  it('gives the compartments of every vehicle so that they are offered by fit', async () => {
    const tanker = (await offered()).vehicles.find((v) => v.no === 'VEH-021')!
    expect(tanker.compartments.length).toBeGreaterThan(0)
    expect(tanker.compartments.reduce((sum, c) => sum + c.volumeL, 0)).toBe(30000)
  })
})

describe('loading preparation', () => {
  it('is created pending by the delivery manager, with the totals to compare', async () => {
    expect((await send('post', BASE, header(['VEH-021']), 'PLN001')).status).toBe(403)
    const prep = await create()
    expect(prep.status).toBe('entry')
    expect(prep.totals.quantityL).toBe(40000)
    expect(prep.totals.capacityL).toBe(33000 + 30000)
    // An order already held by a pending preparation is not taken twice.
    expect((await send('post', BASE, header(['VEH-024']))).status).toBe(409)
  })

  it('says why the sharing is not possible: capacity, then what is left to share', async () => {
    const prep = await create(['VEH-023'])
    expect(prep.issues.some((issue) => issue.code === 'overCapacity')).toBe(true)
    expect(prep.issues.filter((issue) => issue.code === 'unplaced')).toHaveLength(3)
  })

  it('proposes a sharing, refuses a correction that breaks a rule and keeps an unfinished plan', async () => {
    const prep = await create()
    const proposed = (await send('post', `${BASE}/${prep.no}/propose`, {})).data.data as TourApi
    expect(proposed.plan.length).toBeGreaterThan(0)
    // One product per compartment: Essence cannot join Gazole.
    const gazole = proposed.plan.find((entry) => entry.requestNo === 'DL-2026-0021')!
    const essence = proposed.plan.find((entry) => entry.requestNo === 'DL-2026-0020')!
    const mixed = [
      ...proposed.plan.map((entry) =>
        entry === essence ? { ...entry, quantity: entry.quantity - 1 } : entry
      ),
      { ...gazole, requestNo: 'DL-2026-0020', requestLineNo: 1, quantity: 1 }
    ]
    const refused = await send('put', `${BASE}/${prep.no}/plan`, { entries: mixed })
    expect(refused.status).toBe(422)
    expect(refused.data.message).toContain('one product')
    // Over the volume of a compartment.
    const over = await send('put', `${BASE}/${prep.no}/plan`, {
      entries: [
        {
          vehicleNo: 'VEH-006',
          compartmentNo: 3,
          requestNo: 'DL-2026-0021',
          requestLineNo: 1,
          quantity: 9000
        }
      ]
    })
    expect(over.status).toBe(422)
    expect(over.data.message).toContain('9000 L for 8000 L')
    // An unfinished plan is saved; the preparation stays pending.
    const saved = await send('put', `${BASE}/${prep.no}/plan`, {
      entries: [
        {
          vehicleNo: 'VEH-006',
          compartmentNo: 1,
          requestNo: 'DL-2026-0021',
          requestLineNo: 1,
          quantity: 12000
        }
      ]
    })
    const kept = saved.data.data as TourApi
    // Saving a plan does not dispatch: « Dispatcher » is its own action (meeting of 7 December).
    expect(kept.status).toBe('entry')
    // An unfinished plan cannot be dispatched.
    expect((await send('post', `${BASE}/${prep.no}/dispatch`, {})).status).toBe(422)
    expect(
      kept.issues.some((issue) => issue.code === 'unplaced' && issue.requestNo === 'DL-2026-0004')
    ).toBe(true)
    const reread = (await call(server, 'get', `${BASE}/${prep.no}`, { as: 'DSP001' })).data
      .data as TourApi
    expect(reread.plan).toHaveLength(1)
  })

  it('offers only the drivers available on the loading day, and no assigned driver on leave', async () => {
    const read = async () =>
      (await call(server, 'get', `${BASE}/options`, { as: 'DSP001', language: 'en' })).data
        .data as { drivers: { no: string }[]; vehicles: { assignedDriverNo: string | null }[] }
    const before = await read()
    const driver = before.drivers[0]!.no
    server.db.leaveRequests.insert({
      no: 'LR-TOUR',
      employeeNo: driver,
      leaveTypeNo: 'CP',
      startDate: todayIso(),
      endDate: todayIso(),
      status: 'approved',
      reason: '',
      submittedAt: '2026-09-01T08:00:00',
      decisionComment: '',
      decidedAt: '2026-09-02T08:00:00',
      decidedBy: 'FLT001',
      ...seedAudit
    })
    const after = await read()
    expect(after.drivers.some((item) => item.no === driver)).toBe(false)
    expect(after.vehicles.some((item) => item.assignedDriverNo === driver)).toBe(false)
  })

  it('refuses a driver twice in the same tour', async () => {
    const options = (await call(server, 'get', `${BASE}/options`, { as: 'DSP001', language: 'en' }))
      .data.data as { drivers: { no: string }[] }
    const driver = options.drivers[0]!.no
    const body = header(['VEH-021', 'VEH-023'])
    body.vehicles = body.vehicles.map((vehicle) => ({ ...vehicle, driverNo: driver as never }))
    const result = await send('post', BASE, body)
    expect(result.status).toBe(422)
    expect(result.data.message).toContain('already on another truck')
  })

  it('keeps every compartment of a fuel plan full and with one customer, by hand as by proposal', async () => {
    const prep = await create()
    const proposed = (await send('post', `${BASE}/${prep.no}/propose`, {})).data.data as TourApi
    const lines = new Map(
      proposed.plan.map((entry) => [`${entry.vehicleNo}|${entry.compartmentNo}`, 0])
    )
    for (const entry of proposed.plan) {
      const key = `${entry.vehicleNo}|${entry.compartmentNo}`
      lines.set(key, (lines.get(key) ?? 0) + entry.quantity)
    }
    expect(proposed.issues.filter((issue) => issue.code === 'compartmentRule')).toHaveLength(0)
    // By hand: half of a compartment is saved as unfinished, and dispatching refuses it.
    const first = proposed.plan[0]!
    const half = await send('put', `${BASE}/${prep.no}/plan`, {
      entries: [{ ...first, quantity: Math.floor(first.quantity / 2) }]
    })
    expect(half.status).toBe(200)
    const validated = await send('post', `${BASE}/${prep.no}/dispatch`, {})
    expect(validated.status).toBe(422)
    expect(validated.data.message).toContain('not full')
  })

  it('refuses a vehicle without the equipment a delivery point requires', async () => {
    const prep = await create(['VEH-021', 'VEH-023'])
    // Only CT 4203 (VEH-023) carries a pump; CT 4201 (VEH-021) does not.
    const bare = 'VEH-004'
    // DP-009 (order DL-2026-0004) asks for a pump.
    const result = await send('put', `${BASE}/${prep.no}/plan`, {
      entries: [
        {
          vehicleNo: bare,
          compartmentNo: 1,
          requestNo: 'DL-2026-0004',
          requestLineNo: 1,
          quantity: 1000
        }
      ]
    })
    expect(result.status).toBe(422)
    expect(result.data.message).toContain('missing on CT 4201')
  })

  it('validates the plan: one planned order per vehicle, its driver notified, the plan frozen', async () => {
    // CT 4202 waits for a re-inspection and cannot leave: RM 4110 takes its place.
    const prep = await create(['VEH-020', 'VEH-023'])
    await send('post', `${BASE}/${prep.no}/propose`, {})
    // The driver of the tractor and the first route type are kept when none is chosen.
    const kept = server.db.tours.find(prep.no)!.vehicles
    expect(kept.every((v) => v.routeTemplateNo)).toBe(true)
    const options = (
      await call(server, 'get', `${BASE}/options`, { as: 'DSP001', query: { except: prep.no } })
    ).data.data as { drivers: { no: string }[]; routes: { no: string }[] }
    const [first, second] = options.drivers.slice(-2)
    const patched = await send('patch', `${BASE}/${prep.no}`, {
      ...header([]),
      vehicles: [
        {
          vehicleNo: 'VEH-010',
          trailerNo: 'VEH-020',
          driverNo: first!.no,
          routeTemplateNo: 'TNR-ATS',
          departureTime: '07:00'
        },
        {
          vehicleNo: 'VEH-006',
          trailerNo: 'VEH-023',
          driverNo: second!.no,
          routeTemplateNo: 'TNR-ATS',
          departureTime: '07:30'
        }
      ]
    })
    expect(patched.status).toBe(200)
    expect((await send('post', `${BASE}/${prep.no}/dispatch`, {})).status).toBe(200)
    const validated = await send('post', `${BASE}/${prep.no}/validate`, {})
    if (validated.status !== 200) throw new Error(JSON.stringify(validated.data))
    expect(validated.status).toBe(200)
    const done = validated.data.data as TourApi
    expect(done.status).toBe('validated')
    const orderNos = done.vehicles.map((vehicle) => vehicle.orderNo).filter(Boolean) as string[]
    const loaded = new Set(done.plan.map((entry) => entry.vehicleNo))
    expect(orderNos.length).toBeGreaterThan(0)
    expect(orderNos).toHaveLength(loaded.size)
    for (const no of orderNos) {
      const order = (
        await call(server, 'get', `/planning/transport-orders/${no}`, { as: 'PLN001' })
      ).data.data as { status: string; means: string; driverNo: string }
      expect(order.status).toBe('planned')
      expect(order.means).toBe('fleet')
      // Its pickup note and its delivery notes, planned.
      expect(
        (
          await call(server, 'get', `/planning/transport-orders/${no}/pickup-note`, {
            as: 'DSP001'
          })
        ).status
      ).toBe(200)
      const notes = (
        await call(server, 'get', `/planning/transport-orders/${no}/delivery-notes`, {
          as: 'PLN001'
        })
      ).data.data as { state: string }[]
      expect(notes.length).toBeGreaterThan(0)
      expect(notes.every((note) => note.state === 'planned')).toBe(true)
    }
    const placed = new Set(done.plan.map((entry) => entry.requestNo))
    for (const no of placed) {
      expect(server.db.deliveryRequests.find(no)!.transportOrderNo).not.toBeNull()
    }
    // What was left out stays pending.
    for (const no of done.requestNos.filter((item) => !placed.has(item))) {
      expect(server.db.deliveryRequests.find(no)!.transportOrderNo).toBeNull()
    }
    // Each driver is told that the order is entrusted to him.
    expect(
      server.db.notifications.all().filter((row) => row.kind === 'order_assigned')
    ).toHaveLength(orderNos.length)
    // Frozen: the plan no longer changes.
    expect((await send('put', `${BASE}/${prep.no}/plan`, { entries: [] })).status).toBe(409)
    // The pickup note and the loading list follow the depot and the sharing of the preparation
    // (TRS01-US23): the goods are collected where the preparation says, in the compartments chosen.
    const noteOf = async (no: string) =>
      (
        await call(server, 'get', `/planning/transport-orders/${no}/pickup-note`, {
          as: 'DSP001'
        })
      ).data.data as {
        pickupSiteNo: string
        compartments: {
          no: number
          entries: { loadedQuantity: number | null; expectedQuantity: number }[]
        }[]
      }
    for (const no of orderNos) {
      const note = await noteOf(no)
      expect(note.pickupSiteNo).toBe('DEP-ALR')
      const vehicleNo = done.vehicles.find((vehicle) => vehicle.orderNo === no)!.vehicleNo
      for (const compartment of note.compartments) {
        const planned = done.plan
          .filter(
            (entry) => entry.vehicleNo === vehicleNo && entry.compartmentNo === compartment.no
          )
          .reduce((sum, entry) => sum + entry.quantity, 0)
        const shown = compartment.entries.reduce((sum, entry) => sum + entry.expectedQuantity, 0)
        expect(Math.round(shown)).toBe(planned)
      }
    }
  })
})
