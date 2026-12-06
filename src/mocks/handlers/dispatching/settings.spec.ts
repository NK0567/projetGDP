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
const run = (method: 'get' | 'put' | 'patch', url: string, body?: unknown) =>
  call(server, method, url, { as, body, language: 'fr' })

describe('paramètres du dispatching', () => {
  it("rend les valeurs d'origine tant que rien n'est réglé", async () => {
    const rules = await run('get', '/dispatching/settings/rules')
    expect(rules.status).toBe(200)
    expect(rules.data.data).toEqual({
      measures: {
        densityTolerance: 0.025,
        temperatureMin: -20,
        temperatureMax: 60,
        volumeMax: 100000
      },
      deviation: { allowNewOrder: true, allowDepotReturn: true }
    })
  })

  it('applique la température maximale réglée au contrôle des mesures du bon', async () => {
    const saved = await run('put', '/dispatching/settings/measures', {
      densityTolerance: 0.025,
      temperatureMin: -20,
      temperatureMax: 40,
      volumeMax: 100000
    })
    expect(saved.status).toBe(200)
    const refused = await run('patch', '/dispatching/bons/unitary/BU000001', { temperature: 50 })
    expect(refused.status).toBe(422)
    const accepted = await run('patch', '/dispatching/bons/unitary/BU000001', { temperature: 35 })
    expect(accepted.status).toBe(200)
  })

  it('refuse une température minimale au-dessus de la maximale', async () => {
    const refused = await run('put', '/dispatching/settings/measures', {
      densityTolerance: 0.025,
      temperatureMin: 50,
      temperatureMax: 40,
      volumeMax: 100000
    })
    expect(refused.status).toBe(422)
  })

  it('garde au moins une destination de déviation', async () => {
    const refused = await run('put', '/dispatching/settings/deviation', {
      allowNewOrder: false,
      allowDepotReturn: false
    })
    expect(refused.status).toBe(422)
    const one = await run('put', '/dispatching/settings/deviation', {
      allowNewOrder: false,
      allowDepotReturn: true
    })
    expect(one.status).toBe(200)
  })

  it('refuse une section inconnue', async () => {
    const unknown = await run('put', '/dispatching/settings/other', {})
    expect(unknown.status).toBe(404)
  })
})
