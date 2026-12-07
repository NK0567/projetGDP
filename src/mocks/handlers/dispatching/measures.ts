import type { MockDatabase } from '../../db/database'
import { unprocessable } from '../../http/errors'
import { densityRangeOf } from '@/modules/dispatching/settings/domain/dispatchingSettings'
import { DISPATCHING_MESSAGES } from './messages'
import { dispatchingSettings } from './settings'

/* Limits applied to the measures taken at the depot, read from the dispatching settings. The
 * density range of a fuel is its reference density (product sheet) plus or minus the tolerance,
 * so editing the product moves the range and editing the settings widens or narrows it. */
export function densityRange(db: MockDatabase, reference: number | null | undefined) {
  return densityRangeOf(reference, dispatchingSettings(db).measures.densityTolerance)
}

const fr = (value: number, digits = 3) =>
  value.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits })
const frInt = (value: number) => value.toLocaleString('fr-FR', { maximumFractionDigits: 0 })
const raw = (value: unknown) => String(value).replace('.', ',')

export function toNumber(value: unknown, label: string): number {
  const number = Number(value)
  if (!Number.isFinite(number))
    throw unprocessable(DISPATCHING_MESSAGES.measureNotNumber, { label })
  return number
}

export function checkDensity(db: MockDatabase, productNo: string, value: unknown): number {
  const number = toNumber(value, 'Densité')
  const product = db.products.find(productNo)
  const range = densityRange(db, product?.referenceDensity)
  if (number < range.min || number > range.max)
    throw unprocessable(DISPATCHING_MESSAGES.densityOutOfRange, {
      product: product?.name ?? productNo,
      min: fr(range.min),
      max: fr(range.max),
      value: raw(value)
    })
  return number
}

export function checkTemperature(db: MockDatabase, value: unknown): number {
  const { temperatureMin, temperatureMax } = dispatchingSettings(db).measures
  const number = toNumber(value, 'Température')
  if (number < temperatureMin || number > temperatureMax)
    throw unprocessable(DISPATCHING_MESSAGES.temperatureOutOfRange, {
      min: temperatureMin,
      max: temperatureMax,
      value: raw(value)
    })
  return number
}

export function checkVolume(db: MockDatabase, value: unknown, label: string): number {
  const volumeMax = dispatchingSettings(db).measures.volumeMax
  const number = toNumber(value, label)
  if (number < 0 || number > volumeMax)
    throw unprocessable(DISPATCHING_MESSAGES.volumeOutOfRange, {
      label,
      min: frInt(0),
      max: frInt(volumeMax),
      value: raw(value)
    })
  return number
}
