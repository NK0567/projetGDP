import type { MockServer } from '../../index'
import { addDays, todayIso } from '@/utils/date'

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
  const validate = async (no: string) => send('post', `/dispatching/tours/${no}/validate`)

  // TOU-0002: dispatched, the plan is saved but not validated.
  const second = await makeTour(
    'Stations Alarobia, livraison à venir',
    3,
    ['DL-2026-0022', 'DL-2026-0023'],
    [['VEH-001', 'VEH-021']],
    2
  )
  if (second) await propose(second)

  // TOU-0003: validated, the bons are out and the trucks not yet loaded.
  const third = await makeTour(
    'Stations Andraharo, gazole',
    1,
    ['DL-2026-0024', 'DL-2026-0025'],
    [['VEH-002', 'VEH-023']],
    3
  )
  if (third) {
    await propose(third)
    await validate(third)
  }

  // TOU-0004: validated then confirmed after loading, to show the closed tour.
  const fourth = await makeTour(
    'Tournée du matin, chargée et confirmée',
    0,
    ['DL-2026-0026', 'DL-2026-0027'],
    [['VEH-003', 'VEH-021']],
    4
  )
  if (fourth) {
    await propose(fourth)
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

  // Unitary bons: one issued, one confirmed with invoice, one cancelled by an incident.
  const unitary = async (requestNo: string, quantity?: number) => {
    const reply = await send('post', '/dispatching/bons/unitary', { requestNo, quantity })
    return (reply?.data.data as { no?: string } | undefined)?.no ?? null
  }
  const fill = (no: string, vehicleNo: string, driverName: string, picked: number) =>
    send('patch', `/dispatching/bons/unitary/${no}`, {
      vehicleNo,
      driverName,
      permit: 'PC-2417',
      carrierName: 'Transports Ravinala',
      bslNo: `BSL-${no}`,
      customsRegime: 'Consommation',
      pickedUp: picked,
      volume15: Math.round(picked * 0.985),
      temperature: 29,
      density: 0.842
    })

  const issued = await unitary('DL-2026-0028')
  if (issued) await fill(issued, 'VEH-005', 'Rakoto Jean', 0)

  const confirmed = await unitary('DL-2026-0029', 20000)
  if (confirmed) {
    await fill(confirmed, 'VEH-007', 'Andry Rabe', 20000)
    await send('post', `/dispatching/bons/unitary/${confirmed}/confirm`, { invoice: true })
  }

  const cancelled = await unitary('DL-2026-0030')
  if (cancelled) {
    const lists = (await send('get', '/dispatching/bons/incident-lists'))?.data.data as
      | {
          incidentTypes: { no: string }[]
          reasonTypes?: { no: string }[]
          reasonCodes: { no: string; reasonTypeNo: string }[]
        }
      | undefined
    const code = lists?.reasonCodes[0]
    const type = lists?.incidentTypes.find((item) => item.no === 'INC-CANCEL')
    if (code && type) {
      await send('post', `/dispatching/bons/unitary/${cancelled}/incident`, {
        incidentTypeNo: type.no,
        reasonTypeNo: code.reasonTypeNo,
        reasonCodeNo: code.no,
        comment: 'Camion en panne à l’entrée du dépôt',
        cancelBon: true
      })
    }
  }
  // DL-2026-0031 (pickup) is left without a bon so « Créer un enlèvement » can be shown live.
}
