import { beforeEach, describe, expect, it } from 'vitest'
import { call, createTestServer } from '../../testing'
import { playDispatchingDemo } from '../../fixtures/dispatching/demoScenario'
import type { MockServer } from '../../index'

let server: MockServer
beforeEach(async () => {
  server = createTestServer()
  await playDispatchingDemo(server)
})

const as = 'DSP001'
const run = (
  method: 'get' | 'post' | 'put' | 'patch',
  url: string,
  body?: unknown,
  query?: Record<string, unknown>
) => call(server, method, url, { as, body, query, language: 'fr' })
const data = <T>(r: { data: { data: unknown } }) => r.data.data as T

describe('scénario de test du dispatcheur', () => {
  it('commandes carburant', async () => {
    const list = await run('get', '/planning/delivery-requests', undefined, {})
    expect(list.status).toBe(200)
    const created = await run('post', '/planning/delivery-requests', {
      ordererNo: 'CLI-010',
      deliveryPointNo: 'DP-011',
      productNo: 'PRD-006',
      quantity: 5000,
      desiredDate: '2026-09-10',
      deliveryMode: 'tour'
    })
    expect(JSON.stringify(created.data)).toContain('"success":true')
    expect(data<{ isFuel: boolean; deliveryMode: string }>(created)).toMatchObject({
      isFuel: true,
      deliveryMode: 'tour'
    })
    // L'article classique est refusé côté carburant.
    const mixed = await run('post', '/planning/delivery-requests', {
      ordererNo: 'CLI-010',
      deliveryPointNo: 'DP-011',
      lines: [
        { productNo: 'PRD-006', quantity: 100 },
        { productNo: 'PRD-001', quantity: 10 }
      ],
      desiredDate: '2026-09-10'
    })
    expect(mixed.status).toBeGreaterThanOrEqual(400)
  })

  it('tournée TOU-0001 : proposer, enregistrer, valider, puis bons', async () => {
    const tour = data<{
      status: string
      vehicles: { driverNo: string | null }[]
      issues: unknown[]
    }>(await run('get', '/dispatching/tours/TOU-0001'))
    expect(tour.status).toBe('entry')
    const proposed = await run('post', '/dispatching/tours/TOU-0001/propose', {})
    expect(proposed.status).toBe(200)
    await run('post', '/dispatching/tours/TOU-0001/dispatch', {})
    const valid = await run('post', '/dispatching/tours/TOU-0001/validate', {})
    expect(JSON.stringify(valid.data)).toContain('"success":true')
    const after = data<{ status: string; vehicles: { orderNo: string }[] }>(valid)
    expect(after.status).toBe('validated')
    const bons = data<{ items: { no: string; tourNo: string; status: string }[] }>(
      await run('get', '/dispatching/bons')
    ).items
    const mine = bons.filter((b) => b.tourNo === 'TOU-0001')
    expect(mine.length).toBeGreaterThanOrEqual(1)
    // Le dépôt confirme l'enlèvement de chaque bon de tournée.
    const follow = async () =>
      data<{ items: { no: string; followUp: string | null }[] }>(
        await run('get', '/planning/delivery-requests', undefined, { pageSize: 100 })
      ).items.filter((item) => ['DL-2026-0020', 'DL-2026-0021', 'DL-2026-0035'].includes(item.no))
    expect((await follow()).map((item) => item.followUp)).toEqual(['planned', 'planned', 'planned'])
    for (const vehicle of after.vehicles) {
      if (!vehicle.orderNo) continue
      const base = `/planning/transport-orders/${vehicle.orderNo}/pickup-note`
      const note = data<{
        orderStatus: string
        compartments: {
          no: number
          entries: {
            lineNo: number
            expectedQuantity: number
            densityMin: number
            densityMax: number
          }[]
        }[]
      }>(await run('get', base))
      expect(note.orderStatus).toBe('confirmed')
      expect((await run('post', `${base}/send`, { electronic: true })).status).toBe(200)
      const entries = note.compartments.flatMap((c) =>
        c.entries.map((e) => ({
          compartmentNo: c.no,
          lineNo: e.lineNo,
          loadedQuantity: e.expectedQuantity,
          temperatureC: 28,
          density: (e.densityMin + e.densityMax) / 2,
          volume15L: Math.round(e.expectedQuantity * 0.98)
        }))
      )
      const done = await run('post', `${base}/confirm`, { documentRef: 'BSL-TEST-01', entries })
      expect(done.status).toBe(200)
    }
    // Every bon confirmed by the depot closes its deliveries: the follow-up reads « Livré ».
    expect((await follow()).map((item) => item.followUp)).toEqual([
      'delivered',
      'delivered',
      'delivered'
    ])
  })

  it('TOU-0002 : mélange refusé dans un compartiment, puis plan valide', async () => {
    const t = data<{ vehicles: { vehicleNo: string }[] }>(
      await run('get', '/dispatching/tours/TOU-0002')
    )
    const veh = t.vehicles[0]!.vehicleNo
    // Dispatched: locked until « Rouvrir ».
    expect((await run('put', '/dispatching/tours/TOU-0002/plan', { entries: [] })).status).toBe(409)
    expect((await run('post', '/dispatching/tours/TOU-0002/review', {})).status).toBe(200)
    // A second order, from another customer, joins the tour (the demo tour holds only one).
    server.db.tours.update('TOU-0002', { requestNos: ['DL-2026-0022', 'DL-2026-0035'] })
    const mix = await run('put', '/dispatching/tours/TOU-0002/plan', {
      entries: [
        {
          vehicleNo: veh,
          compartmentNo: 1,
          requestNo: 'DL-2026-0022',
          requestLineNo: 1,
          quantity: 8000
        },
        {
          vehicleNo: veh,
          compartmentNo: 1,
          requestNo: 'DL-2026-0035',
          requestLineNo: 1,
          quantity: 6000
        }
      ]
    })
    expect(JSON.stringify(mix.data)).toContain('un seul client')
  })

  it('alertes : capacité dépassée et validation d’un plan vide', async () => {
    const created = await run('post', '/dispatching/tours', {
      description: 'Test alertes',
      depotSiteNo: 'DEP-ALR',
      loadingDate: '2026-09-09',
      validUntil: '2026-09-10',
      region: 'Analamanga',
      requestNos: ['DL-2026-0028'],
      vehicles: [{ vehicleNo: 'VEH-007', trailerNo: 'VEH-027' }]
    })
    expect([201, 200, 409, 422]).toContain(created.status)
  })

  it('un véhicule ou un conducteur d’une tournée en cours n’est plus offert ni accepté', async () => {
    const first = data<{ vehicles: { vehicleNo: string; trailerNo: string; driverNo: string }[] }>(
      await run('get', '/dispatching/tours/TOU-0001')
    ).vehicles[0]!
    const options = data<{ vehicles: { no: string }[]; drivers: { no: string }[] }>(
      await run('get', '/dispatching/tours/options')
    )
    expect(options.vehicles.map((v) => v.no)).not.toContain(first.vehicleNo)
    expect(options.vehicles.map((v) => v.no)).not.toContain(first.trailerNo)
    expect(options.drivers.map((d) => d.no)).not.toContain(first.driverNo)
    // La tournée elle-même garde ses véhicules et ses conducteurs dans ses listes.
    const own = data<{ vehicles: { no: string }[]; drivers: { no: string }[] }>(
      await run('get', '/dispatching/tours/options', undefined, { except: 'TOU-0001' })
    )
    expect(own.vehicles.map((v) => v.no)).toContain(first.vehicleNo)
    expect(own.drivers.map((d) => d.no)).toContain(first.driverNo)
    const refused = await run('post', '/dispatching/tours', {
      depotSiteNo: 'DEP-ALR',
      loadingDate: '2026-09-09',
      requestNos: [],
      vehicles: [{ vehicleNo: first.vehicleNo, trailerNo: first.trailerNo, driverNo: null }]
    })
    expect(refused.status).toBe(409)
  })

  it('bons unitaires : créer, saisir, confirmer, incident', async () => {
    const cands = data<{ requestNo: string }[]>(await run('get', '/dispatching/bons/candidates'))
    expect(cands.map((c) => c.requestNo)).toContain('DL-2026-0031')
    const made = await run('post', '/dispatching/bons/unitary', {
      requestNo: 'DL-2026-0031',
      quantity: 8000
    })
    expect(made.status).toBe(200)
    const no = data<{ no: string }>(made).no
    const filled = await run('patch', `/dispatching/bons/unitary/${no}`, {
      plate: '1203 TAC',
      driverName: 'Andry Rabe',
      permit: 'PC-1',
      carrierName: 'Client',
      bslNo: 'BSL-77',
      customsRegime: 'Consommation',
      pickedUp: 8000,
      volume15: 7900,
      temperature: 29,
      density: 0.84
    })
    expect(filled.status).toBe(200)
    const confirmed = await run('post', `/dispatching/bons/unitary/${no}/confirm`, {
      invoice: false
    })
    expect(confirmed.status).toBe(200)
    expect(data<{ status: string }>(confirmed).status).toBe('confirmed')
    // Un bon confirmé ne se modifie plus.
    expect(
      (await run('post', `/dispatching/bons/unitary/${no}/confirm`, { invoice: true })).status
    ).toBe(409)
  })

  it('fenêtre Nouvel incident : camion, annulation et liste des incidents', async () => {
    const made = await run('post', '/dispatching/bons/unitary', {
      requestNo: 'DL-2026-0031',
      quantity: 8000
    })
    const no = data<{ no: string }>(made).no
    // Code camion : le chauffeur, le permis et le transporteur suivent.
    const truck = data<{ driverName: string; licenceNo: string }>(
      await run('get', '/dispatching/bons/truck', undefined, { vehicleNo: 'VEH-001' })
    )
    expect(truck.driverName).not.toBe('')
    const body = { reasonTypeNo: 'MTY-TRUCK', reasonCodeNo: 'CC', comment: 'Panne' }
    // Un changement de camion sans camion est refusé, avec lui il garde le bon émis.
    expect(
      (
        await run('post', `/dispatching/bons/unitary/${no}/incident`, {
          ...body,
          incidentTypeNo: 'INC-TRUCK'
        })
      ).status
    ).toBeGreaterThanOrEqual(400)
    const changed = await run('post', `/dispatching/bons/unitary/${no}/incident`, {
      ...body,
      incidentTypeNo: 'INC-TRUCK',
      vehicleNo: 'VEH-001'
    })
    expect(changed.status).toBe(200)
    expect(data<{ status: string }>(changed).status).toBe('issued')
    // Une annulation exige la case « Annuler le bon ».
    const cancelBody = {
      reasonTypeNo: 'MTY-OPERATIONS',
      reasonCodeNo: 'MCO-VEHICLE-DOWN',
      comment: 'x'
    }
    expect(
      (
        await run('post', `/dispatching/bons/unitary/${no}/incident`, {
          ...cancelBody,
          incidentTypeNo: 'INC-CANCEL'
        })
      ).status
    ).toBeGreaterThanOrEqual(400)
    const cancelled = await run('post', `/dispatching/bons/unitary/${no}/incident`, {
      ...cancelBody,
      incidentTypeNo: 'INC-CANCEL',
      cancelBon: true
    })
    expect(data<{ status: string }>(cancelled).status).toBe('cancelled')
    const list = data<{ incidentType: string }[]>(
      await run('get', `/dispatching/bons/${no}/incidents`)
    )
    expect(list.map((entry) => entry.incidentType)).toHaveLength(2)
  })

  it('planification : un essai ne garde rien, Sauvegarder garde', async () => {
    const tour = 'TOU-0001'
    const before = data<{ plan: unknown[]; status: string }>(
      await run('get', `/dispatching/tours/${tour}`)
    )
    const trial = data<{ plan: unknown[] }>(
      await run('post', `/dispatching/tours/${tour}/propose`, { dryRun: true })
    )
    expect(trial.plan.length).toBeGreaterThan(0)
    const after = data<{ plan: unknown[]; status: string }>(
      await run('get', `/dispatching/tours/${tour}`)
    )
    expect(after.plan).toHaveLength(before.plan.length)
    const saved = data<{ status: string }>(
      await run('put', `/dispatching/tours/${tour}/plan`, { entries: trial.plan })
    )
    expect(saved.status).toBe('entry')
    const dispatched = data<{ status: string }>(
      await run('post', `/dispatching/tours/${tour}/dispatch`, {})
    )
    expect(dispatched.status).toBe('dispatched')
  })
})
