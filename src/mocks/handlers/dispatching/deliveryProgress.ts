import type { MockDatabase } from '../../db/database'
import { requestLines } from '@/modules/planning/delivery-requests/domain/deliveryRequest'
import { pickupNoteOf } from '../planning/pickup'

/**
 * Where a fuel order stands in its deliveries (meeting of 7 December). The order stays one order,
 * one reference: what is loaded in the validated tours and what the confirmed bons delivered are
 * read from the tours and the bons, never copied into new orders.
 *
 * - loaded: litres placed in the compartments of validated tours (the bons are issued);
 * - delivered: litres of the bons confirmed (compartments of a tour bon, picked-up volume of a
 *   unitary bon);
 * - remaining to plan: what is not loaded yet, offered again to another tour.
 */
export type DeliveryProgress = {
  total: number
  loaded: number
  delivered: number
  /** What is not delivered yet. */
  remaining: number
  /** What no validated tour carries yet: the part another tour may take. */
  toPlan: number
}

interface TourBon {
  tourNo: string
  orderNo: string
  confirmed: boolean
  plan: { requestNo: string; requestLineNo: number; quantity: number }[]
}

function tourBons(db: MockDatabase): TourBon[] {
  return db.tours.all().flatMap((tour) =>
    tour.status !== 'validated'
      ? []
      : tour.vehicles.flatMap((vehicle) => {
          const order = vehicle.orderNo ? db.transportOrders.find(vehicle.orderNo) : undefined
          if (!order || order.cancelledAt) return []
          return [
            {
              tourNo: tour.no,
              orderNo: order.no,
              confirmed: pickupNoteOf(db, order)?.status === 'confirmed',
              plan: order.frozenPlan ?? []
            }
          ]
        })
  )
}

const sumOf = (bons: TourBon[], requestNo: string, lineNo?: number) =>
  bons.reduce(
    (total, bon) =>
      total +
      bon.plan
        .filter(
          (entry) =>
            entry.requestNo === requestNo &&
            (lineNo === undefined || entry.requestLineNo === lineNo)
        )
        .reduce((sum, entry) => sum + entry.quantity, 0),
    0
  )

/** Litres of one order line already loaded in validated tours, the tour `except` left out. */
export function loadedOfLine(
  db: MockDatabase,
  requestNo: string,
  lineNo: number,
  except: string | null = null
): number {
  return sumOf(
    tourBons(db).filter((bon) => bon.tourNo !== except),
    requestNo,
    lineNo
  )
}

export function progressOf(db: MockDatabase, requestNo: string): DeliveryProgress | null {
  const request = db.deliveryRequests.find(requestNo)
  if (!request) return null
  const total = requestLines(request).reduce((sum, line) => sum + line.quantity, 0)
  const bons = tourBons(db)
  const loadedByTours = sumOf(bons, requestNo)
  const deliveredByTours = sumOf(
    bons.filter((bon) => bon.confirmed),
    requestNo
  )
  const unitary = db.unitaryBons
    .all()
    .filter((bon) => bon.requestNo === requestNo && bon.status !== 'cancelled')
  const loadedByBons = unitary.reduce((sum, bon) => sum + bon.quantity, 0)
  const deliveredByBons = unitary
    .filter((bon) => bon.status === 'confirmed')
    .reduce((sum, bon) => sum + bon.pickedUp, 0)
  const loaded = loadedByTours + loadedByBons
  const delivered = deliveredByTours + deliveredByBons
  return {
    total,
    loaded,
    delivered,
    remaining: Math.max(0, total - delivered),
    toPlan: Math.max(0, total - loaded)
  }
}

export type FuelOrderStatus = 'pending' | 'planned' | 'partially_delivered' | 'delivered'

/** The single status of a fuel order, once a tour or a bon holds it. */
export function fuelStatusOf(progress: DeliveryProgress, base: string): FuelOrderStatus | null {
  if (base !== 'pending' && base !== 'planned') return null
  if (progress.total > 0 && progress.delivered >= progress.total) return 'delivered'
  if (progress.delivered > 0) return 'partially_delivered'
  return base === 'planned' || progress.loaded > 0 ? 'planned' : 'pending'
}
