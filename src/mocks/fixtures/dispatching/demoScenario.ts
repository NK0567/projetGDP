import type { MockServer } from '../../index'
import { addDays, todayIso } from '@/utils/date'
import { incidentLists } from '../../handlers/planning/pickup'

/* Plays the Dispatching demo once through the mock API, so every screen starts with tours and
 * bons at each stage of their life. Every step is guarded: a refused step never blocks the app. */

interface Reply {
  status: number
  data: { data: unknown }
}

export async function playDispatchingDemo(server: MockServer): Promise<void> {
  if (server.db.tours.find('TOU-0002')) return
  const send = async (method: 'get' | 'post' | 'put' | 'patch', path: string, body?: unknown) => {
    try {
      return (await server.router.handle({
        method,
        path,
        query: {},
        body: body ?? null,
        authorization: 'Bearer mock.DSP001',
        language: 'fr'
      })) as Reply
    } catch {
      return null
    }
  }
  const options = (await send('get', '/dispatching/tours/options'))?.data.data as
    | { drivers: { no: string }[]; routes: { no: string }[] }
    | undefined
  const drivers = options?.drivers.map((item) => item.no) ?? []
  const route = options?.routes.find((item) => item.no === 'TNR-ATS')?.no ?? options?.routes[0]?.no
  const today = todayIso()

  const makeTour = async (
    description: string,
    offset: number,
    requestNos: string[],
    pairs: [string, string][],
    driverStart: number
  ) => {
    const created = await send('post', '/dispatching/tours', {
      description,
      depotSiteNo: 'DEP-ALR',
      loadingDate: addDays(today, offset),
      validUntil: addDays(today, offset + 2),
      region: 'Analamanga',
      requestNos,
      vehicles: pairs.map(([vehicleNo, trailerNo], index) => ({
        vehicleNo,
        trailerNo,
        driverNo: drivers[driverStart + index] ?? null,
        routeTemplateNo: route ?? null,
        departureTime: index === 0 ? '06:00' : '06:30'
      }))
    })
    return (created?.data.data as { no?: string } | undefined)?.no ?? null
  }
  const propose = async (no: string) => send('post', `/dispatching/tours/${no}/propose`)
  const dispatch = async (no: string) => send('post', `/dispatching/tours/${no}/dispatch`)
  const validate = async (no: string) => send('post', `/dispatching/tours/${no}/validate`)

  const savePlan = (no: string, entries: unknown[]) =>
    send('put', `/dispatching/tours/${no}/plan`, { entries })

  /* The demonstration holds one element per status in each list (orders, tours, bons).
   * TOU-0001 stays in entry, empty, so that every truck and driver stays free for the tests. */

  // TOU-0002: dispatched, the plan is saved but not validated.
  const second = await makeTour(
    'Stations Alarobia, livraison à venir',
    3,
    ['DL-2026-0022'],
    [['VEH-010', 'VEH-023']],
    0
  )
  if (second) {
    await propose(second)
    await dispatch(second)
  }

  // TOU-0003: validated with two trucks, one order each (an order loads on a single truck): the
  // first note is sent to the depot (four compartments to fill when it is validated), the second
  // is only issued.
  const third = await makeTour(
    'Stations Andraharo, deux camions',
    1,
    ['DL-2026-0024', 'DL-2026-0023'],
    [
      ['VEH-003', 'VEH-026'],
      ['VEH-006', 'VEH-027']
    ],
    1
  )
  if (third) {
    await savePlan(third, [
      ...[8000, 8000, 6000, 6000].map((quantity, index) => ({
        vehicleNo: 'VEH-003',
        compartmentNo: index + 1,
        requestNo: 'DL-2026-0024',
        requestLineNo: 1,
        quantity
      })),
      {
        vehicleNo: 'VEH-006',
        compartmentNo: 1,
        requestNo: 'DL-2026-0023',
        requestLineNo: 1,
        quantity: 10000
      }
    ])
    await dispatch(third)
    await validate(third)
    const sent = (await send('get', `/dispatching/tours/${third}`))?.data.data as
      | { vehicles: { vehicleNo: string; orderNo?: string | null }[] }
      | undefined
    const first = sent?.vehicles.find((vehicle) => vehicle.vehicleNo === 'VEH-003')
    if (first?.orderNo)
      await send('post', `/planning/transport-orders/${first.orderNo}/pickup-note/send`, {
        electronic: true
      })
  }

  // TOU-0004: validated then confirmed after loading, to show the closed tour. One truck carries
  // two orders: the first is delivered in full, the second only for half (partial delivery).
  const fourth = await makeTour(
    'Tournée du matin, camion chargé et confirmé (livraison partielle)',
    0,
    ['DL-2026-0026', 'DL-2026-0027'],
    [['VEH-001', 'VEH-021']],
    3
  )
  if (fourth) {
    await savePlan(fourth, [
      {
        vehicleNo: 'VEH-001',
        compartmentNo: 1,
        requestNo: 'DL-2026-0026',
        requestLineNo: 1,
        quantity: 12000
      },
      {
        vehicleNo: 'VEH-001',
        compartmentNo: 2,
        requestNo: 'DL-2026-0027',
        requestLineNo: 1,
        quantity: 10000
      }
    ])
    await dispatch(fourth)
    await validate(fourth)
    const tour = (await send('get', `/dispatching/tours/${fourth}`))?.data.data as
      | { vehicles: { orderNo?: string | null }[] }
      | undefined
    for (const vehicle of tour?.vehicles ?? []) {
      if (!vehicle.orderNo) continue
      // The recipients confirm through their tracking link: the order is then ready to load.
      const order = server.db.transportOrders.find(vehicle.orderNo)
      for (const line of order?.lines ?? []) {
        if (line.trackingToken)
          await send('post', `/public/tracking/${line.trackingToken}/confirm`, {})
      }
      const base = `/planning/transport-orders/${vehicle.orderNo}/pickup-note`
      await send('post', `${base}/send`, { electronic: true })
      const note = (await send('get', base))?.data.data as
        | {
            compartments: {
              no: number
              entries: {
                lineNo: number
                expectedQuantity: number
                isFuel: boolean
                densityMin: number
                densityMax: number
              }[]
            }[]
          }
        | undefined
      if (!note) continue
      const entries = note.compartments.flatMap((compartment) =>
        compartment.entries.map((entry) => ({
          compartmentNo: compartment.no,
          lineNo: entry.lineNo,
          loadedQuantity: entry.expectedQuantity,
          temperatureC: 28,
          density: Math.round(((entry.densityMin + entry.densityMax) / 2) * 1000) / 1000,
          volume15L: Math.round(entry.expectedQuantity * 0.98)
        }))
      )
      await send('post', `${base}/confirm`, { documentRef: 'BSL-DEMO-001', entries })
    }
  }

  // Unitary bon: the one bon of the list that is cancelled. Its order was cancelled afterwards, so
  // the order reads « Annulée » and the bon « Annulé ».
  const lists = incidentLists(server.db)
  const reason = lists.reasonCodes[0]
  const cancelledOrder = server.db.deliveryRequests.find('DL-2026-0032')
  if (cancelledOrder && reason) {
    const kept = {
      cancellationReasonNo: cancelledOrder.cancellationReasonNo,
      cancellationComment: cancelledOrder.cancellationComment,
      cancelledAt: cancelledOrder.cancelledAt,
      cancelledBy: cancelledOrder.cancelledBy
    }
    server.db.deliveryRequests.update('DL-2026-0032', {
      cancellationReasonNo: null,
      cancellationComment: '',
      cancelledAt: null,
      cancelledBy: null
    })
    const bon = await send('post', '/dispatching/bons/unitary', { requestNo: 'DL-2026-0032' })
    const no = (bon?.data.data as { no?: string } | undefined)?.no
    if (no) {
      await send('post', `/dispatching/bons/unitary/${no}/incident`, {
        incidentTypeNo: 'INC-CANCEL',
        reasonTypeNo: reason.reasonTypeNo,
        reasonCodeNo: reason.no,
        comment: '',
        cancelBon: true
      })
    }
    server.db.deliveryRequests.update('DL-2026-0032', kept)
  }
}
