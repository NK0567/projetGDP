import { beforeEach, describe, expect, it } from 'vitest'
import { call, createTestServer } from '../../testing'
import { playDispatchingDemo } from '../../fixtures/dispatching/demoScenario'
import type { MockServer } from '../../index'

let server: MockServer
beforeEach(async () => {
  server = createTestServer()
  await playDispatchingDemo(server)
})

const run = (
  method: 'get' | 'post' | 'put' | 'patch',
  url: string,
  body?: unknown,
  query?: Record<string, unknown>
) => call(server, method, url, { as: 'DSP001', body, query, language: 'fr' })
const data = <T>(r: { data: { data: unknown } }) => r.data.data as T

type Order = {
  no: string
  status: string
  quantity: number
  deliveredQuantity: number | null
  remainingQuantity: number | null
}
const orders = async () =>
  data<{ items: Order[] }>(
    await run('get', '/planning/delivery-requests', undefined, { pageSize: 100 })
  ).items

describe('une commande carburant livrée en plusieurs fois', () => {
  it('reste une seule commande : Planifiée, puis Partiellement livrée, puis Livrée', async () => {
    // Une commande de 40 000 L : les camions de la tournée n'en prennent qu'une partie.
    const created = data<{ no: string }>(
      await run('post', '/planning/delivery-requests', {
        ordererNo: 'CLI-010',
        deliveryPointNo: 'DP-011',
        productNo: 'PRD-006',
        quantity: 40000,
        desiredDate: '2026-09-10',
        deliveryMode: 'tour'
      })
    )
    const tourNo = 'TOU-0001'
    const header = data<Record<string, unknown>>(await run('get', `/dispatching/tours/${tourNo}`))
    expect(
      (
        await run('patch', `/dispatching/tours/${tourNo}`, {
          description: header.description,
          depotSiteNo: header.depotSiteNo,
          loadingDate: header.loadingDate,
          validUntil: header.validUntil,
          region: header.region,
          requestNos: [created.no],
          pumpRequestNos: [],
          vehicles: header.vehicles
        })
      ).status
    ).toBe(200)
    const before = await orders()
    const proposed = data<{ plan: { requestNo: string; quantity: number }[] }>(
      await run('post', `/dispatching/tours/${tourNo}/propose`, {})
    )
    const loaded = proposed.plan.reduce((sum, entry) => sum + entry.quantity, 0)
    const first = { requestNo: created.no, quantity: loaded }
    expect((await run('post', '/dispatching/tours/TOU-0001/dispatch', {})).status).toBe(200)
    const valid = await run('post', '/dispatching/tours/TOU-0001/validate', {})
    expect(valid.status).toBe(200)
    const after = await orders()
    // Aucune commande nouvelle : une commande, une référence.
    expect(after.map((order) => order.no).sort()).toEqual(before.map((order) => order.no).sort())
    const order = after.find((item) => item.no === first.requestNo)!
    expect(order.status).toBe('planned')
    expect(order.deliveredQuantity).toBe(0)
    expect(order.remainingQuantity).toBe(order.quantity)
    // Ce qui n'est pas chargé reste proposé à une autre tournée.
    const offered = data<{ requests: { no: string }[] }>(
      await run('get', '/dispatching/tours/options')
    ).requests.map((request) => request.no)
    if (first.quantity < order.quantity) expect(offered).toContain(first.requestNo)

    // Le dépôt confirme le bon : la quantité livrée est celle des compartiments confirmés.
    const tour = data<{ vehicles: { orderNo: string | null }[] }>(
      await run('get', '/dispatching/tours/TOU-0001')
    )
    const base = `/planning/transport-orders/${tour.vehicles.find((vehicle) => vehicle.orderNo)!.orderNo}/pickup-note`
    const note = data<{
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
    expect(
      (await run('post', `${base}/confirm`, { documentRef: 'BSL-TEST-02', entries })).status
    ).toBe(200)
    const done = (await orders()).find((item) => item.no === first.requestNo)!
    expect(done.deliveredQuantity).toBe(first.quantity)
    expect(done.remainingQuantity).toBe(order.quantity - first.quantity)
    expect(done.status).toBe(first.quantity < order.quantity ? 'partially_delivered' : 'delivered')
  })
})
