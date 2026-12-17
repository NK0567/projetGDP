import { compartmentsOf, familyAllowed } from '@/modules/fleet/vehicles/domain/compartments'
import {
  requestLines,
  deliveryRequestStatus
} from '@/modules/planning/delivery-requests/domain/deliveryRequest'
import type {
  TourApi,
  TourStatus,
  PlanEntry,
  TourIssue,
  TourOptionsApi,
  TourVehicleApi,
  TourVehicleInput,
  TourCheck,
  TourEventApi
} from '@/modules/dispatching/tours/types/tour.types'
import { pointIssue } from '@/modules/planning/transport-orders/domain/transportOrder'
import { todayIso } from '@/utils/date'
import type { MockDatabase } from '../../db/database'
import { nextNo } from '../../db/numbering'
import type { TourEventRow, TourRow } from '../../fixtures/dispatching/tours'
import { readBody, routeParam, stampCreated, stampModified } from '../../http/crudResource'
import { conflict, unprocessable } from '../../http/errors'
import { invalidField, readDate, readNumber, readString, readStringList } from '../../http/input'
import { sessionUser, type MockRequest } from '../../http/types'
import { ok } from '../../http/responses'
import type { MockRouter } from '../../http/router'
import { localize, toMockLanguage, type MockLanguage } from '../../i18n'
import { createAvailability } from '../fleet/availability'
import { driverEmployees, driverFacts, ineligibilityText } from '../fleet/drivers'
import { activeLinks, coupledWith } from '../fleet/links'
import { vehicleStatuses } from '../fleet/vehicleState'
import { isUsable } from '@/modules/fleet/vehicles/domain/vehicleStatus'
import { driverIneligibility } from '@/modules/fleet/drivers/domain/driver'
import { DISPATCHING_MESSAGES } from './messages'
import { registerListAndExport } from './listing'
import { requestPlace, visibleTo } from '../planning/perimeter'
import { loadedOfLine, progressOf } from './deliveryProgress'
import { createPlannedOrder, goodsCarriers, serving } from '../planning/transportOrders'
import { nowIsoDateTime } from '@/utils/date'

/** Tours that call for the most action first: to plan, to validate, to confirm, done. */
const STATUS_ACTION_ORDER = ['entry', 'dispatched', 'validated', 'confirmed']

const FEATURE = 'DISPATCHTOUR'
const BASE = '/dispatching/tours'

interface Compartment {
  no: number
  volumeL: number | null
  families: string[]
  content: string
  fullFill: boolean
}

interface ReqLine {
  requestNo: string
  requestLineNo: number
  deliveryPointNo: string
  customerNo: string
  recipientName: string
  deliveryPointName: string
  desiredDate: string
  productNo: string
  productName: string
  family: string
  unit: string
  litres: boolean
  quantity: number
}

const isLitre = (unit: string) => ['litre', 'l'].includes(unit.toLowerCase())

/** The compartments of a combination; a vehicle without any is one space. */
function compartmentsOfVehicle(db: MockDatabase, vehicle: TourVehicleInput): Compartment[] {
  const rules = compartmentsOf(
    goodsCarriers(db, vehicle.vehicleNo, vehicle.trailerNo).flatMap((item) => item.compartments),
    null
  )
  if (!rules.length) {
    return [{ no: 1, volumeL: null, families: [], content: 'mixed', fullFill: false }]
  }
  return rules.map((item) => ({
    no: item.no,
    volumeL: item.volumeL,
    families: [...item.families],
    content: item.content,
    fullFill: item.fullFill
  }))
}

/** The lines of the orders of a tour. An order is one order, one reference: what other validated
 * tours already carry is taken off, so what is offered is what is left to load. */
function requestLinesOf(
  db: MockDatabase,
  requestNos: readonly string[],
  tourNo: string | null = null
): ReqLine[] {
  return requestNos.flatMap((no) => {
    const request = db.deliveryRequests.find(no)
    if (!request) return []
    const point = db.deliveryPoints.find(request.deliveryPointNo)
    const recipient = point ? db.customers.find(point.customerNo) : undefined
    return requestLines(request).map((line) => {
      const product = db.products.find(line.productNo)
      return {
        requestNo: no,
        requestLineNo: line.lineNo,
        deliveryPointNo: request.deliveryPointNo,
        customerNo: request.ordererNo,
        recipientName: recipient?.name ?? '',
        deliveryPointName: point?.name ?? '',
        desiredDate: request.desiredDate,
        productNo: line.productNo,
        productName: product?.name ?? line.productNo,
        family: product?.family ?? '',
        unit: product?.unit ?? '',
        litres: isLitre(product?.unit ?? ''),
        quantity: Math.max(0, line.quantity - loadedOfLine(db, no, line.lineNo, tourNo))
      }
    })
  })
}

const plateOf = (db: MockDatabase, no: string | null) =>
  no ? (db.vehicles.find(no)?.plate ?? no) : ''
const lineKey = (requestNo: string, lineNo: number) => `${requestNo}#${lineNo}`

/** An order ticked « Pompe » on the tour needs a truck with a pump, whatever its delivery point says. */
const pumpTicked = (
  pumpRequestNos: readonly string[],
  mine: readonly PlanEntry[],
  lines: ReadonlyMap<string, { deliveryPointNo: string }>,
  pointNo: string
) =>
  mine.some(
    (entry) =>
      pumpRequestNos.includes(entry.requestNo) &&
      lines.get(lineKey(entry.requestNo, entry.requestLineNo))?.deliveryPointNo === pointNo
  )

/**
 * The rules that refuse a correction of the plan (TRS01-US22): the volume of a compartment,
 * its accepted categories and content, the compatibility of the products travelling together,
 * and the equipment a delivery point needs. Returns the first rule broken, as text.
 */
function brokenRule(
  db: MockDatabase,
  language: MockLanguage,
  vehicle: TourVehicleInput,
  entries: readonly PlanEntry[],
  lines: ReadonlyMap<string, ReqLine>,
  pumpRequestNos: readonly string[] = []
): string | null {
  const plate = plateOf(db, vehicle.trailerNo) || plateOf(db, vehicle.vehicleNo)
  const mine = entries.filter((entry) => entry.vehicleNo === vehicle.vehicleNo)
  const say = (text: Parameters<typeof localize>[1], params: Record<string, string | number>) =>
    localize(language, text, params)
  for (const compartment of compartmentsOfVehicle(db, vehicle)) {
    const held = mine
      .filter((entry) => entry.compartmentNo === compartment.no)
      .map((entry) => ({ entry, line: lines.get(lineKey(entry.requestNo, entry.requestLineNo))! }))
    for (const { line } of held) {
      if (!familyAllowed(compartment.families, line.family)) {
        return say(DISPATCHING_MESSAGES.tourCompartmentFamily, {
          compartment: compartment.no,
          plate,
          family: line.family
        })
      }
    }
    if (new Set(held.map((h) => h.line.customerNo)).size > 1) {
      return say(DISPATCHING_MESSAGES.tourCompartmentCustomers, {
        compartment: compartment.no,
        plate
      })
    }
    if (
      compartment.content === 'one_product' &&
      new Set(held.map((h) => h.line.productNo)).size > 1
    ) {
      return say(DISPATCHING_MESSAGES.tourCompartmentContent, {
        compartment: compartment.no,
        plate,
        what: language === 'fr' ? 'produit' : 'product'
      })
    }
    if (compartment.content === 'one_family' && new Set(held.map((h) => h.line.family)).size > 1) {
      return say(DISPATCHING_MESSAGES.tourCompartmentContent, {
        compartment: compartment.no,
        plate,
        what: language === 'fr' ? 'catégorie' : 'category'
      })
    }
    const used = held.filter((h) => h.line.litres).reduce((sum, h) => sum + h.entry.quantity, 0)
    if (compartment.volumeL !== null && used > compartment.volumeL) {
      return say(DISPATCHING_MESSAGES.tourCompartmentVolume, {
        compartment: compartment.no,
        plate,
        used,
        volume: compartment.volumeL
      })
    }
  }
  /* Planning is only a simulation: nothing is loaded yet, so there is no cleaning or product
   * succession to check here (meeting of 14 December). */
  const served = serving(db, vehicle.vehicleNo, vehicle.trailerNo)
  const points = [
    ...new Set(
      mine.map((entry) => lines.get(lineKey(entry.requestNo, entry.requestLineNo))!.deliveryPointNo)
    )
  ]
  for (const pointNo of points) {
    const point = db.deliveryPoints.find(pointNo)
    if (!point) continue
    const issue = pointIssue(
      [
        {
          name: point.name,
          pumpRequired: point.pumpRequired || pumpTicked(pumpRequestNos, mine, lines, pointNo),
          acceptedVehicleTypeNos: point.acceptedVehicleTypeNos
        }
      ],
      served.typeNo,
      served.hasPump
    )
    if (issue) {
      return say(DISPATCHING_MESSAGES.tourEquipment, {
        point: point.name,
        plate,
        equipment:
          issue.code === 'pumpRequired'
            ? language === 'fr'
              ? 'une pompe'
              : 'a pump'
            : language === 'fr'
              ? 'un autre type de véhicule'
              : 'another vehicle type'
      })
    }
  }
  return null
}

/** The verification of TRS01-US20: is the sharing possible, and if not, why. */
function issuesOf(db: MockDatabase, row: TourRow, lines: ReqLine[]): TourIssue[] {
  const issues: TourIssue[] = []
  const byKey = new Map(lines.map((line) => [lineKey(line.requestNo, line.requestLineNo), line]))
  const vehicles = row.vehicles.map((vehicle) => ({
    vehicle,
    compartments: compartmentsOfVehicle(db, vehicle)
  }))
  const quantityL = lines
    .filter((line) => line.litres)
    .reduce((sum, line) => sum + line.quantity, 0)
  const capacityL = vehicles.reduce(
    (sum, item) => sum + item.compartments.reduce((total, c) => total + (c.volumeL ?? 0), 0),
    0
  )
  if (row.vehicles.length && quantityL > capacityL)
    issues.push({ code: 'overCapacity', quantityL, capacityL })
  for (const { vehicle, compartments } of vehicles) {
    const plate = plateOf(db, vehicle.trailerNo) || plateOf(db, vehicle.vehicleNo)
    const mine = row.plan.filter((entry) => entry.vehicleNo === vehicle.vehicleNo)
    for (const compartment of compartments) {
      const held = mine.filter((entry) => entry.compartmentNo === compartment.no)
      const used = held
        .filter((entry) => byKey.get(lineKey(entry.requestNo, entry.requestLineNo))?.litres)
        .reduce((sum, entry) => sum + entry.quantity, 0)
      // Fuel never travels in a half-filled compartment.
      if (used > 0 && compartment.volumeL !== null && used < compartment.volumeL) {
        issues.push({
          code: 'compartmentRule',
          plate,
          compartmentNo: compartment.no,
          rule: 'fullFill',
          usedL: used,
          volumeL: compartment.volumeL
        })
      }
      if (
        new Set(
          held.map((entry) => byKey.get(lineKey(entry.requestNo, entry.requestLineNo))?.customerNo)
        ).size > 1
      ) {
        issues.push({
          code: 'compartmentRule',
          plate,
          compartmentNo: compartment.no,
          rule: 'oneCustomer'
        })
      }
    }
    const served = serving(db, vehicle.vehicleNo, vehicle.trailerNo)
    const points = [
      ...new Set(
        mine.map(
          (entry) => byKey.get(lineKey(entry.requestNo, entry.requestLineNo))?.deliveryPointNo ?? ''
        )
      )
    ]
    for (const pointNo of points) {
      const point = db.deliveryPoints.find(pointNo)
      if (!point) continue
      const issue = pointIssue(
        [
          {
            name: point.name,
            pumpRequired:
              point.pumpRequired || pumpTicked(row.pumpRequestNos ?? [], mine, byKey, pointNo),
            acceptedVehicleTypeNos: point.acceptedVehicleTypeNos
          }
        ],
        served.typeNo,
        served.hasPump
      )
      if (issue) {
        issues.push({
          code: 'equipmentMissing',
          plate,
          point: point.name,
          equipment: issue.code === 'pumpRequired' ? 'pump' : 'vehicleType'
        })
      }
    }
  }
  for (const line of lines) {
    const placed = row.plan
      .filter(
        (entry) => entry.requestNo === line.requestNo && entry.requestLineNo === line.requestLineNo
      )
      .reduce((sum, entry) => sum + entry.quantity, 0)
    if (placed < line.quantity) {
      issues.push({
        code: 'unplaced',
        requestNo: line.requestNo,
        product: line.productName,
        quantity: line.quantity - placed,
        unit: line.unit
      })
    }
  }
  return issues
}

function issueLabel(language: MockLanguage, issue: TourIssue): string {
  const fr = language === 'fr'
  switch (issue.code) {
    case 'overCapacity':
      return fr
        ? `Quantité supérieure à la capacité (${issue.quantityL} L pour ${issue.capacityL} L).`
        : `Quantity above capacity (${issue.quantityL} L for ${issue.capacityL} L).`
    case 'compartmentRule':
      if (issue.rule === 'oneCustomer') {
        return fr
          ? `Le compartiment ${issue.compartmentNo} de ${issue.plate} contient les produits de deux clients.`
          : `Compartment ${issue.compartmentNo} of ${issue.plate} holds the products of two customers.`
      }
      return fr
        ? `Le compartiment ${issue.compartmentNo} de ${issue.plate} n'est pas plein (${issue.usedL ?? 0} L sur ${issue.volumeL ?? 0} L).`
        : `Compartment ${issue.compartmentNo} of ${issue.plate} is not full (${issue.usedL ?? 0} L of ${issue.volumeL ?? 0} L).`
    case 'equipmentMissing':
      return fr
        ? `${issue.point} : équipement exigé absent sur ${issue.plate}.`
        : `${issue.point}: required equipment missing on ${issue.plate}.`
    case 'unplaced':
      return fr
        ? `${issue.requestNo} : ${issue.quantity} ${issue.unit} de ${issue.product} restent à livrer.`
        : `${issue.requestNo}: ${issue.quantity} ${issue.unit} of ${issue.product} left to deliver.`
  }
}

/** The verification shown step by step before the plan is validated, each with its verdict. */
function checksOf(
  language: MockLanguage,
  issues: TourIssue[],
  row: TourRow,
  vehicles: TourVehicleApi[]
): TourCheck[] {
  const fr = language === 'fr'
  const of = (pick: (issue: TourIssue) => boolean) =>
    issues.filter(pick).map((issue) => issueLabel(language, issue))
  const line = (code: string, found: string[], good: string): TourCheck => ({
    code,
    ok: found.length === 0,
    detail: found.length ? found.join(' ') : good
  })
  const used = vehicles.filter((vehicle) => row.plan.some((e) => e.vehicleNo === vehicle.vehicleNo))
  const incomplete = used
    .filter((vehicle) => !vehicle.driverNo || !vehicle.routeTemplateNo)
    .map((vehicle) =>
      fr
        ? `${vehicle.trailerPlate || vehicle.plate} : conducteur ou itinéraire manquant.`
        : `${vehicle.trailerPlate || vehicle.plate}: driver or route missing.`
    )
  return [
    line(
      'compartmentsFull',
      of((i) => i.code === 'compartmentRule' && i.rule === 'fullFill'),
      fr ? 'Tous les compartiments utilisés sont pleins.' : 'Every compartment in use is full.'
    ),
    line(
      'oneCustomer',
      of((i) => i.code === 'compartmentRule' && i.rule === 'oneCustomer'),
      fr ? 'Un seul client par compartiment.' : 'One customer per compartment.'
    ),
    line(
      'capacity',
      of((i) => i.code === 'overCapacity'),
      fr ? 'La capacité des camions est suffisante.' : 'The vehicles have enough capacity.'
    ),
    line(
      'equipment',
      of((i) => i.code === 'equipmentMissing'),
      fr
        ? 'Les équipements exigés aux points de livraison sont là.'
        : 'The equipment required at delivery points is there.'
    ),
    line(
      'drivers',
      incomplete,
      fr
        ? 'Chaque camion a son conducteur et son itinéraire.'
        : 'Every vehicle has its driver and route.'
    ),
    line(
      'allPlaced',
      of((i) => i.code === 'unplaced'),
      fr ? 'Toutes les quantités sont placées.' : 'Every quantity is placed.'
    )
  ]
}

export function preparationApi(
  db: MockDatabase,
  row: TourRow,
  language: MockLanguage = 'fr'
): TourApi {
  const lines = requestLinesOf(db, row.requestNos, row.no)
  const byKey = new Map(lines.map((line) => [lineKey(line.requestNo, line.requestLineNo), line]))
  const names = new Map(
    db.employees
      .all()
      .map((employee) => [employee.no, `${employee.firstName} ${employee.lastName}`])
  )
  const vehicles: TourVehicleApi[] = row.vehicles.map((vehicle) => {
    const compartments = compartmentsOfVehicle(db, vehicle).map((compartment) => ({
      ...compartment,
      usedL: row.plan
        .filter(
          (entry) => entry.vehicleNo === vehicle.vehicleNo && entry.compartmentNo === compartment.no
        )
        .filter((entry) => byKey.get(lineKey(entry.requestNo, entry.requestLineNo))?.litres)
        .reduce((sum, entry) => sum + entry.quantity, 0)
    }))
    const known = compartments.filter((c) => c.volumeL !== null)
    return {
      ...vehicle,
      plate: plateOf(db, vehicle.vehicleNo),
      trailerPlate: plateOf(db, vehicle.trailerNo),
      driverName: vehicle.driverNo ? (names.get(vehicle.driverNo) ?? vehicle.driverNo) : '',
      capacityL: known.length ? known.reduce((sum, c) => sum + (c.volumeL ?? 0), 0) : null,
      compartments
    }
  })
  const issues = issuesOf(db, row, lines)
  const units = new Map<string, number>()
  for (const line of lines) units.set(line.unit, (units.get(line.unit) ?? 0) + line.quantity)
  return {
    no: row.no,
    depotSiteNo: row.depotSiteNo,
    depotName: db.sites.find(row.depotSiteNo)?.name ?? row.depotSiteNo,
    loadingDate: row.loadingDate,
    validUntil: row.validUntil,
    region: row.region,
    status: tourStatus(db, row),
    description: row.description ?? '',
    validatedAt: row.validatedAt ?? null,
    validatedBy: row.validatedBy ?? null,
    requestNos: row.requestNos,
    pumpRequestNos: row.pumpRequestNos ?? [],
    vehicles,
    requestLines: lines.map((line) => ({
      requestNo: line.requestNo,
      requestLineNo: line.requestLineNo,
      ordererNo: line.customerNo,
      recipientName: line.recipientName,
      deliveryPointNo: line.deliveryPointNo,
      deliveryPointName: line.deliveryPointName,
      region: requestPlace(db, line.deliveryPointNo).regions[0] ?? '',
      desiredDate: line.desiredDate,
      productNo: line.productNo,
      productName: line.productName,
      unit: line.unit,
      quantity: line.quantity,
      placed: row.plan
        .filter(
          (entry) =>
            entry.requestNo === line.requestNo && entry.requestLineNo === line.requestLineNo
        )
        .reduce((sum, entry) => sum + entry.quantity, 0)
    })),
    plan: row.plan,
    totals: {
      byUnit: [...units].map(([unit, quantity]) => ({ unit, quantity })),
      quantityL: lines.filter((line) => line.litres).reduce((sum, line) => sum + line.quantity, 0),
      capacityL: vehicles.reduce((sum, vehicle) => sum + (vehicle.capacityL ?? 0), 0)
    },
    issues: issues.map((issue) => ({ ...issue, detail: issueLabel(language, issue) })),
    checks: checksOf(language, issues, row, vehicles),
    events: eventsApi(row, language),
    createdAt: row.createdAt,
    createdBy: row.createdBy,
    modifiedAt: row.modifiedAt,
    modifiedBy: row.modifiedBy
  }
}

/** The history of a tour. A tour created before the history existed shows its creation from its audit fields. */
function eventsApi(row: TourRow, language: MockLanguage): TourEventApi[] {
  const fr = language === 'fr'
  const recorded = row.events ?? []
  const all: TourEventRow[] = recorded.some((event) => event.kind === 'created')
    ? recorded
    : [{ at: row.createdAt, by: row.createdBy, kind: 'created' }, ...recorded]
  return all.map((event) => {
    const place = `${fr ? 'Compartiment' : 'Compartment'} ${event.compartmentNo} ${fr ? 'de' : 'of'} ${event.plate}`
    const detail =
      event.kind === 'loaded'
        ? `${place} : ${event.content}`
        : event.kind === 'emptied'
          ? `${place} ${fr ? 'vidé' : 'emptied'}`
          : ''
    return { at: event.at, by: event.by, kind: event.kind, detail }
  })
}

/** What a save changed on the plan, compartment by compartment: who loaded which compartment. */
function planEvents(
  db: MockDatabase,
  row: TourRow,
  plan: PlanEntry[],
  request: MockRequest
): TourEventRow[] {
  const lines = requestLinesOf(db, row.requestNos, row.no)
  const nameOf = (entry: PlanEntry) =>
    lines.find(
      (line) => line.requestNo === entry.requestNo && line.requestLineNo === entry.requestLineNo
    )?.productName ?? entry.requestNo
  const contentOf = (entries: PlanEntry[], vehicleNo: string, compartmentNo: number) => {
    const byProduct = new Map<string, number>()
    for (const entry of entries) {
      if (entry.vehicleNo !== vehicleNo || entry.compartmentNo !== compartmentNo) continue
      byProduct.set(nameOf(entry), (byProduct.get(nameOf(entry)) ?? 0) + entry.quantity)
    }
    return [...byProduct].map(([name, quantity]) => `${name} ${quantity} L`).join(', ')
  }
  const places = new Map<string, { vehicleNo: string; compartmentNo: number }>()
  for (const entry of [...row.plan, ...plan]) {
    places.set(`${entry.vehicleNo}|${entry.compartmentNo}`, {
      vehicleNo: entry.vehicleNo,
      compartmentNo: entry.compartmentNo
    })
  }
  const at = nowIsoDateTime()
  const by = sessionUser(request).code
  const events: TourEventRow[] = []
  for (const { vehicleNo, compartmentNo } of places.values()) {
    const before = contentOf(row.plan, vehicleNo, compartmentNo)
    const after = contentOf(plan, vehicleNo, compartmentNo)
    if (before === after) continue
    const vehicle = row.vehicles.find((x) => x.vehicleNo === vehicleNo)
    const plate = plateOf(db, vehicle?.trailerNo ?? null) || plateOf(db, vehicleNo)
    events.push(
      after
        ? { at, by, kind: 'loaded', plate, compartmentNo, content: after }
        : { at, by, kind: 'emptied', plate, compartmentNo }
    )
  }
  return events
}

const eventOf = (request: MockRequest, kind: TourEventRow['kind']): TourEventRow => ({
  at: nowIsoDateTime(),
  by: sessionUser(request).code,
  kind
})

/** A tour only carries fuel: a request is offered when all its products are fuels. */
function isFuelRequest(db: MockDatabase, requestNo: string): boolean {
  const request = db.deliveryRequests.find(requestNo)
  if (!request) return false
  const lines = requestLines(request)
  return lines.length > 0 && lines.every((line) => db.products.find(line.productNo)?.isFuel)
}

function tourStatus(db: MockDatabase, row: TourRow): TourStatus {
  if (row.status === 'pending') return row.dispatched && row.plan.length ? 'dispatched' : 'entry'
  const orderNos = row.vehicles.flatMap((vehicle) => (vehicle.orderNo ? [vehicle.orderNo] : []))
  const confirmed =
    orderNos.length > 0 &&
    orderNos.every((no) => !!db.transportOrders.find(no)?.pickup?.confirmedAt)
  return confirmed ? 'confirmed' : 'validated'
}

/* An order is offered to a tour while something is left to load: waiting, or already planned
 * in another tour for a part only (meeting of 7 December). */
const pending = (db: MockDatabase, no: string) => {
  const request = db.deliveryRequests.find(no)
  if (!request) return false
  const status = deliveryRequestStatus(request, todayIso())
  if (status === 'pending') return true
  return status === 'planned' && (progressOf(db, no)?.toPlan ?? 0) > 0
}

/** Requests already held by another pending preparation are not offered twice. */
function heldElsewhere(db: MockDatabase, requestNo: string, except: string | null) {
  return db.tours
    .all()
    .some(
      (row) => row.no !== except && row.status === 'pending' && row.requestNos.includes(requestNo)
    )
}

/** The vehicles and drivers held by another tour that is not over: a tour holds them until it is confirmed. */
function heldByOtherTours(db: MockDatabase, except: string | null) {
  const vehicles = new Set<string>()
  const drivers = new Set<string>()
  for (const row of db.tours.all()) {
    if (row.no === except || tourStatus(db, row) === 'confirmed') continue
    for (const vehicle of row.vehicles) {
      vehicles.add(vehicle.vehicleNo)
      if (vehicle.trailerNo) vehicles.add(vehicle.trailerNo)
      if (vehicle.driverNo) drivers.add(vehicle.driverNo)
    }
  }
  return { vehicles, drivers }
}

/**
 * The trips of the tours that are over (confirmed): their truck, trailer and driver are free again,
 * even while the fleet still lists the trip as open.
 */
function tripsOfClosedTours(db: MockDatabase): Set<string> {
  const trips = new Set<string>()
  for (const row of db.tours.all()) {
    if (tourStatus(db, row) !== 'confirmed') continue
    for (const vehicle of row.vehicles) {
      const order = vehicle.orderNo ? db.transportOrders.find(vehicle.orderNo) : undefined
      if (order?.tripNo) trips.add(order.tripNo)
    }
  }
  return trips
}

function readHeader(
  db: MockDatabase,
  body: Record<string, unknown>,
  except: string | null,
  language: MockLanguage = 'fr'
) {
  const depotSiteNo = readString(body, 'depotSiteNo')
  if (!depotSiteNo || !db.sites.find(depotSiteNo))
    throw unprocessable(DISPATCHING_MESSAGES.tourDepotRequired)
  const loadingDate = readDate(body, 'loadingDate', { required: true })!
  const validUntil = readDate(body, 'validUntil')
  if (validUntil && validUntil < loadingDate) throw invalidField('validUntil')
  // Not typed on the card (GU): the region follows the depot.
  const region = readString(body, 'region') || (db.sites.find(depotSiteNo)?.region ?? '')
  const description = readString(body, 'description')
  const requestNos = readStringList(body, 'requestNos')
  for (const no of requestNos) {
    if (!isFuelRequest(db, no)) throw unprocessable(DISPATCHING_MESSAGES.tourNotFuel, { no })
    if (!pending(db, no) || heldElsewhere(db, no, except)) {
      throw conflict(DISPATCHING_MESSAGES.tourRequestNotPending, { no })
    }
  }
  const raw = Array.isArray(body.vehicles) ? body.vehicles : []
  const vehicles: TourVehicleInput[] = []
  const taken = heldByOtherTours(db, except)
  for (const item of raw) {
    if (!item || typeof item !== 'object') throw invalidField('vehicles')
    const entry = item as Record<string, unknown>
    const vehicleNo = readString(entry, 'vehicleNo')
    if (!db.vehicles.find(vehicleNo)) throw invalidField('vehicles')
    const trailerNo = readString(entry, 'trailerNo') || null
    if (trailerNo && !db.vehicles.find(trailerNo)) throw invalidField('vehicles')
    // Left empty, the driver is the one assigned to the tractor, if he can drive.
    const assigned = activeLinks(db).assignmentByVehicle.get(vehicleNo)?.employeeNo ?? null
    const assignedEmployee = assigned ? db.employees.find(assigned) : undefined
    // The assigned driver comes along only when he can drive today; otherwise it is left to choose.
    const assignedFits =
      !!assignedEmployee &&
      !driverIneligibility(driverFacts(db, assignedEmployee, todayIso())).length &&
      !taken.drivers.has(assigned!)
    const driverNo = readString(entry, 'driverNo') || (assignedFits ? assigned : null)
    if (driverNo && !db.employees.find(driverNo)) throw invalidField('vehicles')
    if (driverNo) {
      const employee = db.employees.find(driverNo)!
      const driver = `${employee.firstName} ${employee.lastName}`
      // A driver who is not allowed to drive (licence, documents, status) is not sent out, unless
      // the preparation already had him.
      const known = except ? (db.tours.find(except)?.vehicles ?? []) : []
      const reasons = driverIneligibility(driverFacts(db, employee, todayIso()))
      if (reasons.length && !known.some((v) => v.driverNo === driverNo)) {
        throw unprocessable(DISPATCHING_MESSAGES.tourDriverIneligible, {
          driver,
          reasons: ineligibilityText(language, reasons)
        })
      }
      if (taken.drivers.has(driverNo)) {
        throw conflict(DISPATCHING_MESSAGES.tourDriverTaken, { driver })
      }
      // One driver cannot take two trucks out in the same tour.
      if (vehicles.some((v) => v.driverNo === driverNo)) {
        throw unprocessable(DISPATCHING_MESSAGES.tourDriverTwice, { driver })
      }
    }
    // Left empty, the first active route type is kept; the dispatcher can change it.
    const routeTemplateNo =
      readString(entry, 'routeTemplateNo') ||
      db.routeTemplates.all().find((route) => route.active)?.no ||
      null
    if (routeTemplateNo && !db.routeTemplates.find(routeTemplateNo)) throw invalidField('vehicles')
    const departureTime = readString(entry, 'departureTime') || '06:00'
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(departureTime)) throw invalidField('vehicles')
    const plate = plateOf(db, trailerNo) || plateOf(db, vehicleNo)
    // A vehicle that is immobilized or out of service is not sent out, unless the preparation
    // already had it (it then shows on the vehicle's own line).
    const kept = except ? (db.tours.find(except)?.vehicles ?? []) : []
    const statuses = vehicleStatuses(db)
    for (const no of [vehicleNo, trailerNo]) {
      const status = no ? statuses.get(no) : undefined
      const alreadyThere = kept.some((v) => v.vehicleNo === no || v.trailerNo === no)
      if (status && !isUsable(status.status) && !alreadyThere) {
        throw unprocessable(DISPATCHING_MESSAGES.tourVehicleUnusable, { plate: plateOf(db, no) })
      }
    }
    // A vehicle already in a tour that is not over is not free: no overlap between tours.
    for (const no of [vehicleNo, trailerNo]) {
      if (no && taken.vehicles.has(no)) {
        throw conflict(DISPATCHING_MESSAGES.tourVehicleTaken, { plate: plateOf(db, no) || no })
      }
    }
    // The vehicle drives: a tanker or a semi-trailer comes as the trailer of a tractor.
    const type = db.vehicleTypes.find(db.vehicles.find(vehicleNo)!.vehicleTypeNo)
    if (!type?.motorized)
      throw unprocessable(DISPATCHING_MESSAGES.tourVehicleNotMotorized, { plate })
    if (vehicles.some((v) => v.vehicleNo === vehicleNo)) {
      throw unprocessable(DISPATCHING_MESSAGES.tourVehicleTwice, { plate })
    }
    if (!goodsCarriers(db, vehicleNo, trailerNo).length) {
      throw unprocessable(DISPATCHING_MESSAGES.tourVehicleNoGoods, { plate })
    }
    vehicles.push({ vehicleNo, trailerNo, driverNo, routeTemplateNo, departureTime })
  }
  // An order removed from the tour no longer carries its « Pompe » tick.
  const pumpRequestNos = readStringList(body, 'pumpRequestNos').filter((no) =>
    requestNos.includes(no)
  )
  return {
    description,
    depotSiteNo,
    loadingDate,
    validUntil,
    region,
    requestNos,
    pumpRequestNos,
    vehicles
  }
}

/** Reads and checks a plan: every entry on a vehicle, a compartment and a line of the preparation. */
function readPlan(
  db: MockDatabase,
  row: TourRow,
  raw: unknown,
  language: MockLanguage
): PlanEntry[] {
  if (!Array.isArray(raw)) throw invalidField('entries')
  const lines = new Map(
    requestLinesOf(db, row.requestNos, row.no).map((line) => [
      lineKey(line.requestNo, line.requestLineNo),
      line
    ])
  )
  const entries: PlanEntry[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') throw invalidField('entries')
    const entry = item as Record<string, unknown>
    const vehicleNo = readString(entry, 'vehicleNo')
    const compartmentNo = readNumber(entry, 'compartmentNo', { required: true, min: 1 }) ?? 0
    const requestNo = readString(entry, 'requestNo')
    const requestLineNo = readNumber(entry, 'requestLineNo', { required: true, min: 1 }) ?? 0
    const quantity = readNumber(entry, 'quantity', { required: true, min: 0 }) ?? 0
    const vehicle = row.vehicles.find((v) => v.vehicleNo === vehicleNo)
    if (
      !vehicle ||
      !lines.has(lineKey(requestNo, requestLineNo)) ||
      !compartmentsOfVehicle(db, vehicle).some((c) => c.no === compartmentNo)
    ) {
      throw unprocessable(DISPATCHING_MESSAGES.tourEntryUnknown)
    }
    if (quantity > 0) entries.push({ vehicleNo, compartmentNo, requestNo, requestLineNo, quantity })
  }
  for (const line of lines.values()) {
    const placed = entries
      .filter((e) => e.requestNo === line.requestNo && e.requestLineNo === line.requestLineNo)
      .reduce((sum, e) => sum + e.quantity, 0)
    if (placed > line.quantity) {
      throw unprocessable(DISPATCHING_MESSAGES.tourOverRequest, {
        no: line.requestNo,
        quantity: line.quantity,
        unit: line.unit
      })
    }
  }
  for (const vehicle of row.vehicles) {
    const broken = brokenRule(db, language, vehicle, entries, lines, row.pumpRequestNos ?? [])
    if (broken) throw unprocessable({ fr: broken, en: broken })
  }
  return entries
}

/**
 * A first sharing to correct afterwards: the largest lines first, each in the first vehicle
 * and compartments that accept it without breaking a rule. What finds no room stays to share.
 */
function propose(db: MockDatabase, row: TourRow): PlanEntry[] {
  const lines = requestLinesOf(db, row.requestNos, row.no)
  const byKey = new Map(lines.map((line) => [lineKey(line.requestNo, line.requestLineNo), line]))
  const entries: PlanEntry[] = []
  const taken = new Set<string>()
  const key = (vehicle: TourVehicleInput, no: number) => `${vehicle.vehicleNo}|${no}`
  // The biggest lines first. A line goes on one vehicle, in compartments filled to the brim: the
  // group that comes closest to the quantity ordered, the rest staying to deliver later.
  for (const line of [...lines].sort((a, b) => b.quantity - a.quantity)) {
    let best: { vehicle: TourVehicleInput; picks: Compartment[]; sum: number } | null = null
    for (const vehicle of row.vehicles) {
      const free = compartmentsOfVehicle(db, vehicle).filter(
        (compartment) => !taken.has(key(vehicle, compartment.no))
      )
      for (let mask = 1; mask < 1 << free.length; mask++) {
        const picks = free.filter((_, index) => mask & (1 << index))
        if (picks.some((compartment) => compartment.volumeL === null)) continue
        const sum = picks.reduce((total, compartment) => total + (compartment.volumeL ?? 0), 0)
        if (sum > line.quantity || (best && sum < best.sum)) continue
        if (best && sum === best.sum && picks.length >= best.picks.length) continue
        const tried = [
          ...entries,
          ...picks.map((compartment) => ({
            vehicleNo: vehicle.vehicleNo,
            compartmentNo: compartment.no,
            requestNo: line.requestNo,
            requestLineNo: line.requestLineNo,
            quantity: compartment.volumeL ?? 0
          }))
        ]
        if (brokenRule(db, 'fr', vehicle, tried, byKey, row.pumpRequestNos ?? [])) continue
        best = { vehicle, picks, sum }
      }
    }
    if (!best) continue
    for (const compartment of best.picks) {
      taken.add(key(best.vehicle, compartment.no))
      entries.push({
        vehicleNo: best.vehicle.vehicleNo,
        compartmentNo: compartment.no,
        requestNo: line.requestNo,
        requestLineNo: line.requestLineNo,
        quantity: compartment.volumeL ?? 0
      })
    }
  }
  return entries
}

export function registerTourHandlers(router: MockRouter, db: MockDatabase): void {
  const editable = (no: string) => {
    const row = db.tours.findOrFail(no)
    if (row.status !== 'pending') throw conflict(DISPATCHING_MESSAGES.tourValidated)
    return row
  }
  /* Once dispatched, the tour is locked: nothing changes until « Rouvrir ». */
  const unlocked = (no: string) => {
    const row = editable(no)
    if (row.dispatched && row.plan.length) throw conflict(DISPATCHING_MESSAGES.tourDispatchedLocked)
    return row
  }

  registerListAndExport(router, {
    basePath: BASE,
    feature: FEATURE,
    rows: (request) =>
      db.tours
        .all()
        // The user only sees the depots and the regions he is assigned to (GU, planification).
        .filter((row) =>
          visibleTo(db, sessionUser(request).code, {
            siteNos: [row.depotSiteNo],
            regions: row.region ? [row.region] : []
          })
        )
        .sort((a, b) => a.no.localeCompare(b.no))
        .map((row) => {
          const tour = preparationApi(db, row)
          return {
            ...tour,
            // The statuses that ask for the most action come first (meeting of 4 December).
            statusRank: STATUS_ACTION_ORDER.indexOf(tour.status),
            // The tabs of the application: « Tournées actives » (the default one) and the rest.
            tab: tour.status === 'entry' || tour.status === 'dispatched' ? 'active' : 'closed',
            vehicleCount: tour.vehicles.length,
            requestCount: tour.requestNos.length,
            // The orders of the tour in one text, so that « Tournées » of an order can filter on it.
            orderNos: tour.requestNos,
            quantityL: tour.totals.quantityL,
            capacityL: tour.totals.capacityL,
            plates: tour.vehicles.map((vehicle) => vehicle.plate).join(', ')
          }
        }),
    searchColumns: ['no', 'description', 'depotName', 'plates'],
    optionFields: { status: 'tourStatus' }
  })

  router.get(`${BASE}/options`, { feature: FEATURE, action: 'read' }, (request) => {
    const except = request.query?.except ? String(request.query.except) : null
    const perimeter = db.perimeters.find(sessionUser(request).code)
    const allowedDepot = (no: string, region: string) =>
      !perimeter ||
      (!perimeter.depotNos.length && !perimeter.regions.length) ||
      perimeter.depotNos.includes(no) ||
      perimeter.regions.includes(region)
    const types = new Map(db.vehicleTypes.all().map((type) => [type.no, type]))
    const statuses = vehicleStatuses(db)
    const links = activeLinks(db)
    // Only what can really go out on the loading day is offered, by the check the fleet uses for
    // its trips (fit for the road, on leave, held by another trip). What the preparation already
    // holds stays listed so that its lines keep their names.
    const day = request.query?.loadingDate ? String(request.query.loadingDate) : todayIso()
    const availability = createAvailability(
      db,
      { start: `${day}T00:00:00`, end: `${day}T23:59:59` },
      toMockLanguage(request.language)
    )
    const held = except ? (db.tours.find(except)?.vehicles ?? []) : []
    const heldVehicle = (no: string) => held.some((v) => v.vehicleNo === no || v.trailerNo === no)
    const heldDriver = (no: string) => held.some((v) => v.driverNo === no)
    // Free means in no tour that is not over (confirmed): the lists never offer a vehicle or a
    // driver of another tour, so two tours cannot overlap.
    const taken = heldByOtherTours(db, except)
    const closedTrips = tripsOfClosedTours(db)
    const stillBusy = (item: { code: string; tripNo?: string }) =>
      item.code === 'unusable' ||
      (item.code === 'busy' && !(item.tripNo && closedTrips.has(item.tripNo)))
    const vehicleFree = (no: string, motorized: boolean) =>
      heldVehicle(no) ||
      (!taken.vehicles.has(no) &&
        !availability.vehicleUnavailability(no, motorized ? 'motorized' : 'towed').some(stillBusy))
    const driverFree = (no: string) =>
      heldDriver(no) ||
      (!taken.drivers.has(no) &&
        !availability
          .driverUnavailability(no)
          .some((item) => item.code === 'ineligible' || stillBusy(item)))
    // The driver assigned to a tractor comes with it only when he can drive that day.
    const assignedFree = (no: string | undefined) => {
      const employee = no ? db.employees.find(no) : undefined
      return employee && driverEmployees(db).some((d) => d.no === no) && driverFree(employee.no)
        ? employee.no
        : null
    }
    const ownCompartments = (no: string) =>
      compartmentsOfVehicle(db, {
        vehicleNo: no,
        trailerNo: links.couplingByVehicle.has(no)
          ? coupledWith(links.couplingByVehicle.get(no)!, no)
          : null,
        driverNo: null
      }).flatMap((item) =>
        item.volumeL ? [{ volumeL: item.volumeL, families: [...item.families] }] : []
      )
    const options: TourOptionsApi = {
      depots: db.sites
        .all()
        .filter((site) => site.siteTypeNo === 'DEPOT' && allowedDepot(site.no, site.region))
        .map((site) => ({ no: site.no, name: site.name, region: site.region })),
      regions: [
        ...new Set(
          db.sites
            .all()
            .map((site) => site.region)
            .filter(
              (r) => r && (!perimeter || !perimeter.regions.length || perimeter.regions.includes(r))
            )
        )
      ].sort(),
      requests: db.deliveryRequests
        .all()
        .filter(
          (row) =>
            isFuelRequest(db, row.no) &&
            (row.deliveryMode ?? 'tour') === 'tour' &&
            pending(db, row.no) &&
            !heldElsewhere(db, row.no, except)
        )
        .map((row) => {
          const point = db.deliveryPoints.find(row.deliveryPointNo)
          // What is offered is what is left to load: a part may already be in another tour.
          const lines = requestLines(row).map((line) => ({
            ...line,
            quantity: Math.max(0, line.quantity - loadedOfLine(db, row.no, line.lineNo))
          }))
          return {
            no: row.no,
            ordererNo: row.ordererNo,
            deliveryPointNo: row.deliveryPointNo,
            recipientName: point ? (db.customers.find(point.customerNo)?.name ?? '') : '',
            deliveryPointName: point?.name ?? '',
            region: requestPlace(db, row.deliveryPointNo).regions[0] ?? '',
            desiredDate: row.desiredDate,
            quantityL: lines
              .filter((line) => isLitre(db.products.find(line.productNo)?.unit ?? ''))
              .reduce((sum, line) => sum + line.quantity, 0),
            status: deliveryRequestStatus(row, todayIso()) === 'planned' ? 'planned' : 'pending',
            lines: lines.flatMap((line) => {
              const product = db.products.find(line.productNo)
              return isLitre(product?.unit ?? '') && line.quantity > 0
                ? [{ family: product?.family ?? '', litres: line.quantity }]
                : []
            }),
            summary: lines
              .map((line) => {
                const product = db.products.find(line.productNo)
                return `${product?.name ?? line.productNo} ${line.quantity} ${product?.unit ?? ''}`.trim()
              })
              .join(', ')
          }
        }),
      // Only the vehicles that may go out are offered: not immobilized, not out of service.
      vehicles: db.vehicles
        .all()
        .filter((vehicle) => {
          const status = statuses.get(vehicle.no)
          return (
            !vehicle.removal &&
            (!status || isUsable(status.status)) &&
            vehicleFree(vehicle.no, types.get(vehicle.vehicleTypeNo)?.motorized ?? false)
          )
        })
        .map((vehicle) => ({
          no: vehicle.no,
          plate: vehicle.plate,
          typeName: types.get(vehicle.vehicleTypeNo)?.name ?? '',
          carriesGoods: types.get(vehicle.vehicleTypeNo)?.carriesGoods ?? false,
          motorized: types.get(vehicle.vehicleTypeNo)?.motorized ?? false,
          // A fuel tour loads tankers only: the trailers offered are the ones with compartments.
          tanker: vehicle.vehicleTypeNo === 'TANKER',
          // Choosing a tractor brings its trailer and its driver (TRS01-US20).
          coupledTrailerNo: links.couplingByVehicle.has(vehicle.no)
            ? coupledWith(links.couplingByVehicle.get(vehicle.no)!, vehicle.no)
            : null,
          assignedDriverNo: assignedFree(links.assignmentByVehicle.get(vehicle.no)?.employeeNo),
          // What the truck can load with its coupled tanker: the choice only offers the trucks
          // that cover the quantity of the chosen orders (meeting, Nouvelle tournée).
          capacityL: ownCompartments(vehicle.no).reduce((sum, item) => sum + item.volumeL, 0),
          compartments: ownCompartments(vehicle.no)
        })),
      // Only the drivers who may drive today are offered (licence, documents, status).
      drivers: driverEmployees(db)
        .filter(
          (employee) =>
            (heldDriver(employee.no) ||
              !driverIneligibility(driverFacts(db, employee, todayIso())).length) &&
            driverFree(employee.no)
        )
        .map((employee) => ({
          no: employee.no,
          name: `${employee.firstName} ${employee.lastName}`
        })),
      routes: db.routeTemplates
        .all()
        .filter((route) => route.active)
        .map((route) => ({ no: route.no, name: route.name }))
    }
    return ok(options)
  })

  router.get(`${BASE}/:no`, { feature: FEATURE, action: 'read' }, (request) =>
    ok(
      preparationApi(
        db,
        db.tours.findOrFail(routeParam(request, 'no')),
        toMockLanguage(request.language)
      )
    )
  )

  /* A new preparation is pending (TRS01-US20). */
  router.post(BASE, { feature: FEATURE, action: 'insert' }, (request) => {
    const header = readHeader(db, readBody(request), null, toMockLanguage(request.language))
    const no = nextNo(
      db.tours.all().map((row) => row.no),
      'TOU-',
      4
    )
    const row = stampCreated<TourRow>({ no, ...header, status: 'pending', plan: [] }, request)
    row.events = [eventOf(request, 'created')]
    db.tours.insert(row)
    return ok(preparationApi(db, row, toMockLanguage(request.language)))
  })

  /* The header, the orders and the vehicles change while pending; the plan keeps what still fits. */
  router.patch(`${BASE}/:no`, { feature: FEATURE, action: 'update' }, (request) => {
    const row = unlocked(routeParam(request, 'no'))
    const header = readHeader(db, readBody(request), row.no, toMockLanguage(request.language))
    const plan = row.plan.filter(
      (entry) =>
        header.requestNos.includes(entry.requestNo) &&
        header.vehicles.some((vehicle) => vehicle.vehicleNo === entry.vehicleNo)
    )
    db.tours.update(row.no, {
      ...header,
      plan,
      events: [
        ...(row.events ?? []),
        eventOf(request, 'updated'),
        ...planEvents(db, row, plan, request)
      ],
      ...stampModified(request)
    })
    return ok(preparationApi(db, db.tours.findOrFail(row.no), toMockLanguage(request.language)))
  })

  /* Validating freezes the plan: each vehicle with orders becomes a transport order planned
   * with its driver, who is notified; its pickup note and the delivery notes follow from the
   * order (TRS01-US23). Orders left out of the plan stay pending. */
  router.post(`${BASE}/:no/validate`, { feature: FEATURE, action: 'update' }, (request) => {
    const row = editable(routeParam(request, 'no'))
    if (!row.dispatched) throw unprocessable(DISPATCHING_MESSAGES.tourNotDispatched)
    const language = toMockLanguage(request.language)
    const lines = requestLinesOf(db, row.requestNos, row.no)
    // What the vehicles cannot take stays pending; a broken rule on the plan blocks.
    const blocking = issuesOf(db, row, lines).filter(
      (issue) => issue.code !== 'unplaced' && issue.code !== 'overCapacity'
    )
    if (blocking.length) {
      throw unprocessable(DISPATCHING_MESSAGES.tourNotValidable, {
        details: blocking.map((issue) => issueLabel(language, issue)).join(' ')
      })
    }
    if (!row.plan.length) throw unprocessable(DISPATCHING_MESSAGES.tourEmptyPlan)
    // A request goes on one vehicle only; it may be loaded in part (one order, one reference).
    const byRequest = new Map<string, Set<string>>()
    for (const entry of row.plan) {
      byRequest.set(
        entry.requestNo,
        (byRequest.get(entry.requestNo) ?? new Set()).add(entry.vehicleNo)
      )
    }
    for (const [requestNo, vehicles] of byRequest) {
      if (vehicles.size > 1) {
        throw unprocessable(DISPATCHING_MESSAGES.tourRequestSpread, { no: requestNo })
      }
    }
    const used = row.vehicles.filter((vehicle) =>
      row.plan.some((e) => e.vehicleNo === vehicle.vehicleNo)
    )
    for (const vehicle of used) {
      if (!vehicle.driverNo || !vehicle.routeTemplateNo) {
        throw unprocessable(DISPATCHING_MESSAGES.tourVehicleIncomplete, {
          plate: plateOf(db, vehicle.trailerNo) || plateOf(db, vehicle.vehicleNo)
        })
      }
    }
    const vehicles = row.vehicles.map((vehicle) => {
      if (!used.includes(vehicle)) return vehicle
      const requests = [...byRequest]
        .filter(([, set]) => set.has(vehicle.vehicleNo))
        .map(([no]) => ({
          no,
          lineNos: lines.filter((line) => line.requestNo === no).map((line) => line.requestLineNo)
        }))
      const orderNo = createPlannedOrder(db, request, {
        requests,
        routeTemplateNo: vehicle.routeTemplateNo!,
        plannedDeparture: `${row.loadingDate}T${vehicle.departureTime ?? '06:00'}:00`,
        vehicleNo: vehicle.vehicleNo,
        trailerNo: vehicle.trailerNo,
        driverNo: vehicle.driverNo!,
        comment: row.no,
        depotSiteNo: row.depotSiteNo,
        plan: row.plan
          .filter((entry) => entry.vehicleNo === vehicle.vehicleNo)
          .map(({ compartmentNo, requestNo, requestLineNo, quantity }) => ({
            compartmentNo,
            requestNo,
            requestLineNo,
            quantity
          }))
      })
      return { ...vehicle, orderNo }
    })
    db.tours.update(row.no, {
      status: 'validated',
      validatedAt: nowIsoDateTime(),
      validatedBy: sessionUser(request).code,
      events: [...(row.events ?? []), eventOf(request, 'validated')],
      vehicles,
      ...stampModified(request)
    })
    return ok(preparationApi(db, db.tours.findOrFail(row.no), toMockLanguage(request.language)))
  })

  /* « Dispatcher » (meeting of 7 December): an explicit action, not a side effect of saving.
   * Only a tour with a plan whose rules hold can be dispatched. */
  router.post(`${BASE}/:no/dispatch`, { feature: FEATURE, action: 'update' }, (request) => {
    const row = editable(routeParam(request, 'no'))
    const language = toMockLanguage(request.language)
    if (!row.plan.length) throw unprocessable(DISPATCHING_MESSAGES.tourEmptyPlan)
    const blocking = issuesOf(db, row, requestLinesOf(db, row.requestNos, row.no)).filter(
      (issue) => issue.code !== 'unplaced' && issue.code !== 'overCapacity'
    )
    if (blocking.length) {
      throw unprocessable(DISPATCHING_MESSAGES.tourNotValidable, {
        details: blocking.map((issue) => issueLabel(language, issue)).join(' ')
      })
    }
    db.tours.update(row.no, {
      dispatched: true,
      events: [...(row.events ?? []), eventOf(request, 'dispatched')],
      ...stampModified(request)
    })
    return ok(preparationApi(db, db.tours.findOrFail(row.no), language))
  })

  /* « Rouvrir » (meeting of 8 December): the tour goes back to « En saisie » so the
   * plan can be changed again; it has to be dispatched anew. */
  router.post(`${BASE}/:no/review`, { feature: FEATURE, action: 'update' }, (request) => {
    const row = editable(routeParam(request, 'no'))
    if (!(row.dispatched && row.plan.length)) {
      throw unprocessable(DISPATCHING_MESSAGES.tourNotReviewable)
    }
    db.tours.update(row.no, {
      dispatched: false,
      events: [...(row.events ?? []), eventOf(request, 'reopened')],
      ...stampModified(request)
    })
    return ok(preparationApi(db, db.tours.findOrFail(row.no), toMockLanguage(request.language)))
  })

  router.post(`${BASE}/:no/propose`, { feature: FEATURE, action: 'update' }, (request) => {
    const row = unlocked(routeParam(request, 'no'))
    // « Proposition auto » only fills the window: nothing is kept until « Sauvegarder ».
    const trial = (request.body as { dryRun?: unknown } | null)?.dryRun === true
    if (trial) {
      return ok(
        preparationApi(db, { ...row, plan: propose(db, row) }, toMockLanguage(request.language))
      )
    }
    const proposed = propose(db, row)
    db.tours.update(row.no, {
      plan: proposed,
      events: [...(row.events ?? []), ...planEvents(db, row, proposed, request)],
      ...stampModified(request)
    })
    return ok(preparationApi(db, db.tours.findOrFail(row.no), toMockLanguage(request.language)))
  })

  /* A correction that breaks a rule is refused with the rule; an unfinished plan is saved and
   * the preparation stays pending (TRS01-US22). */
  router.put(`${BASE}/:no/plan`, { feature: FEATURE, action: 'update' }, (request) => {
    const row = unlocked(routeParam(request, 'no'))
    const plan = readPlan(db, row, readBody(request).entries, toMockLanguage(request.language))
    // A trial (dryRun) is verified like a save, but nothing is kept.
    if (readBody(request).dryRun === true) {
      return ok(preparationApi(db, { ...row, plan }, toMockLanguage(request.language)))
    }
    db.tours.update(row.no, {
      plan,
      events: [...(row.events ?? []), ...planEvents(db, row, plan, request)],
      ...stampModified(request)
    })
    return ok(preparationApi(db, db.tours.findOrFail(row.no), toMockLanguage(request.language)))
  })
}
