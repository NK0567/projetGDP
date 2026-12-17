import { describe, expect, it } from 'vitest'
import { fitOf, rankByFit } from './vehicleFit'

const tank = (...volumes: number[]) =>
  volumes.map((volumeL) => ({ volumeL, families: [] as string[] }))
const fuel = (litres: number, family = 'gazole') => ({ family, litres })

describe('fitOf', () => {
  it('fills the compartments that match the order and leaves none empty', () => {
    const fit = fitOf(tank(10000, 10000), [fuel(20000)])
    expect(fit).toMatchObject({ emptyL: 0, emptyCount: 0, unplacedL: 0 })
  })
  it('counts the compartments that stay empty', () => {
    const fit = fitOf(tank(10000, 10000, 5000), [fuel(20000)])
    expect(fit).toMatchObject({ emptyL: 5000, emptyCount: 1, unplacedL: 0 })
  })
  it('never goes over the ordered quantity and keeps what does not fit', () => {
    const fit = fitOf(tank(8000, 8000), [fuel(10000)])
    expect(fit).toMatchObject({ emptyL: 8000, unplacedL: 2000 })
    expect(fit.residual).toEqual([{ family: 'gazole', litres: 2000 }])
  })
  it('respects the families of a compartment', () => {
    const fit = fitOf([{ volumeL: 10000, families: ['essence'] }], [fuel(10000)])
    expect(fit).toMatchObject({ emptyL: 10000, unplacedL: 10000 })
  })
})

describe('rankByFit', () => {
  const candidates = [
    { no: 'BIG', compartments: tank(10000, 10000, 10000) },
    { no: 'EXACT', compartments: tank(10000, 10000) },
    { no: 'SMALL', compartments: tank(10000) },
    { no: 'UNKNOWN', compartments: [] }
  ]
  it('offers first the vehicle with the fewest litres left empty, unknown ones last', () => {
    expect(rankByFit(candidates, [fuel(20000)])).toEqual(['EXACT', 'SMALL', 'BIG', 'UNKNOWN'])
  })
  it('imposes no order when there is nothing to deliver', () => {
    expect(rankByFit(candidates, [])).toEqual([])
  })
})
