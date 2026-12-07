import type { MockDatabase } from '../../db/database'
import { nextNo } from '../../db/numbering'
import type { UnitaryBonRow } from '../../fixtures/dispatching/unitaryBons'
import { readBody, routeParam, stampCreated, stampModified } from '../../http/crudResource'
import { conflict, notFound, unprocessable } from '../../http/errors'
import { todayIso } from '@/utils/date'
import { invalidField, readDate, readNumber, readString } from '../../http/input'
import { ok } from '../../http/responses'
import type { MockRouter } from '../../http/router'
import { incidentLists, pickupNoteOf, vehicleCandidate } from '../planning/pickup'
import { sessionUser } from '../../http/types'
import { DISPATCHING_MESSAGES } from './messages'
import { toNumber } from './measures'
import { registerListAndExport } from './listing'

/** The bons that call for the most action first. */
const BON_ACTION_ORDER = ['issued', 'sent', 'confirmed', 'cancelled']

const FEATURE = 'DISPATCHBON'

/**
 * The dispatching notes (bons) of the validated tours: one per vehicle, made when the tour is
 * validated. It tells where the note stands, from issued to confirmed by the depot, or cancelled
 * by an incident. The operations on a note (confirm, change vehicle or depot, cancel, deviate)
 * are the pickup operations of its transport order.
 */
export function registerBonHandlers(router: MockRouter, db: MockDatabase): void {
  const allBons = () => {
    const bons = db.tours
      .all()
      .filter((tour) => tour.status === 'validated')
      .flatMap((tour) =>
        tour.vehicles.flatMap((vehicle) => {
          if (!vehicle.orderNo) return []
          const order = db.transportOrders.find(vehicle.orderNo)
          if (!order) return []
          const note = pickupNoteOf(db, order)
          // A change of truck is made on the trip of the order: the bon follows it.
          const truckNo =
            (order.tripNo ? db.trips.find(order.tripNo)?.vehicleNo : '') || vehicle.vehicleNo
          const cancelled = !!order.cancelledAt
          const lines = order.lines.map((line) => ({
            product: db.products.find(line.productNo)?.name ?? line.productNo,
            litres: line.quantity
          }))
          return [
            {
              no: order.no,
              tourNo: tour.no,
              depotSiteNo: note?.pickupSiteNo || tour.depotSiteNo,
              depotName:
                db.sites.find(note?.pickupSiteNo || tour.depotSiteNo)?.name ?? tour.depotSiteNo,
              plate: db.vehicles.find(truckNo)?.plate ?? truckNo,
              trailerPlate: vehicle.trailerNo
                ? (db.vehicles.find(vehicle.trailerNo)?.plate ?? vehicle.trailerNo)
                : '',
              driverName: note?.driverName ?? '',
              plannedDeparture: order.plannedDeparture,
              // A bon whose deliveries were all cancelled, deviated or sent back is cancelled itself.
              status:
                cancelled ||
                (!!note?.deliveries.length &&
                  !note.deliveries.some((d) => d.state === 'open' || d.state === 'done') &&
                  note.status !== 'confirmed')
                  ? 'cancelled'
                  : (note?.status ?? 'issued'),
              orderStatus: note?.orderStatus ?? 'cancelled',
              confirmedAt: note?.confirmedAt ?? null,
              documentRef: note?.documentRef ?? '',
              litres: lines.reduce((sum, line) => sum + line.litres, 0),
              products: [...new Set(lines.map((line) => line.product))].join(', '),
              stations: note?.deliveries ?? [],
              requestNo: [...new Set(order.lines.map((line) => line.deliveryRequestNo))].join(' '),
              validUntil: tour.validUntil,
              createdAt: tour.createdAt,
              createdBy: tour.createdBy,
              validatedBy: tour.validatedBy ?? null
            }
          ]
        })
      )
    const unitary = db.unitaryBons.all().map((bon) => unitaryApi(db, bon))
    // The statuses that ask for the most action come first: to send, to confirm, done, cancelled.
    const rank = (status: string) => BON_ACTION_ORDER.indexOf(status)
    return (
      [...bons.map((bon) => ({ ...bon, kind: 'tour' as const, unitary: null })), ...unitary]
        .sort((a, b) => b.no.localeCompare(a.no))
        // One value per order, so that a list narrowed to an order finds the bons that carry it.
        .map((bon) => ({
          ...bon,
          requestNos: bon.requestNo ? bon.requestNo.split(' ') : [],
          statusRank: rank(bon.status)
        }))
    )
  }
  registerListAndExport(router, {
    basePath: '/dispatching/bons',
    feature: FEATURE,
    rows: allBons,
    searchColumns: ['no', 'tourNo', 'plate', 'driverName', 'products'],
    optionFields: { status: 'bonStatus', kind: 'bonKind' }
  })

  /* The card of a bon; the fixed GET routes (candidates, incident lists) rank before it. */
  router.get('/dispatching/bons/:no', { feature: FEATURE, action: 'read' }, (request) => {
    const no = routeParam(request, 'no')
    const bon = allBons().find((item) => item.no === no)
    if (!bon) throw notFound()
    return ok(bon)
  })

  /* The orders a bon outside a tour can be made for: a pickup by the client or the pipeline, with
   * no bon in progress yet (the guide asks to check the delivery condition on the order). */
  router.get('/dispatching/bons/candidates', { feature: FEATURE, action: 'read' }, () => {
    const busy = new Set(
      db.unitaryBons
        .all()
        .filter((bon) => bon.status !== 'cancelled')
        .map((bon) => bon.requestNo)
    )
    const rows = db.deliveryRequests
      .all()
      .filter(
        (row) =>
          (row.deliveryMode === 'pickup' || row.deliveryMode === 'pipeline') &&
          !row.cancelledAt &&
          !row.rejectedAt &&
          !busy.has(row.no)
      )
      .map((row) => {
        const line = (row.lines ?? [])[0]
        return {
          requestNo: row.no,
          mode: row.deliveryMode,
          recipient: db.customers.find(row.ordererNo)?.name ?? row.ordererNo,
          productName: db.products.find(line?.productNo ?? row.productNo)?.name ?? '',
          quantity: line?.quantity ?? row.quantity
        }
      })
    return ok(rows)
  })

  /* « Code camion »: choosing a truck fills its driver, his licence and the carrier. */
  router.get('/dispatching/bons/truck', { feature: FEATURE, action: 'read' }, (request) =>
    ok(vehicleCandidate(db, String(request.query?.vehicleNo ?? '')))
  )

  /* « Incidents » of a bon: what was reported on it, whatever its kind. */
  router.get('/dispatching/bons/:no/incidents', { feature: FEATURE, action: 'read' }, (request) => {
    const no = routeParam(request, 'no')
    const lists = incidentLists(db)
    const typeName = (key: string) => lists.incidentTypes.find((i) => i.no === key)?.name ?? key
    const reasonName = (key: string) => lists.reasonTypes.find((i) => i.no === key)?.name ?? key
    const codeName = (key: string) => lists.reasonCodes.find((i) => i.no === key)?.name ?? key
    const unitary = db.unitaryBons.find(no)
    if (unitary) {
      return ok(
        unitary.incidents.map((item, index) => ({
          no: `${no}-${index + 1}`,
          at: item.at,
          by: item.by,
          incidentType: typeName(item.incidentTypeNo),
          reasonType: reasonName(item.reasonTypeNo),
          reasonCode: `${item.reasonCodeNo} · ${codeName(item.reasonCodeNo)}`,
          detail: item.detail,
          comment: item.comment
        }))
      )
    }
    const order = db.transportOrders.find(no)
    if (!order) throw notFound()
    const rows = order.lines
      .filter((line) => line.incident)
      .map((line) => ({
        key: `${line.deliveryPointNo ?? ''}|${line.incident!.at}`,
        item: line.incident!,
        detail: line.deliveryRequestNo ?? ''
      }))
    const seen = new Set<string>()
    const list = rows
      .filter((row) => (seen.has(row.key) ? false : (seen.add(row.key), true)))
      .map((row, index) => ({
        no: `${no}-${index + 1}`,
        at: row.item.at,
        by: row.item.by,
        incidentType: typeName(row.item.incidentTypeNo),
        reasonType: reasonName(row.item.reasonTypeNo),
        reasonCode: `${row.item.reasonCodeNo} · ${codeName(row.item.reasonCodeNo)}`,
        detail: row.item.deviatedToRequestNo
          ? `${row.detail} → ${row.item.deviatedToRequestNo}`
          : row.detail,
        comment: row.item.comment
      }))
    const truck = order.events
      .filter((event) => event.kind === 'pickup_vehicle_changed')
      .map((event, index) => {
        const [plate, code = '', note = ''] = event.detail.split(' · ')
        return {
          no: `${no}-T${index + 1}`,
          at: event.at,
          by: event.by,
          incidentType: typeName('INC-TRUCK'),
          reasonType: code
            ? reasonName(lists.reasonCodes.find((c) => c.no === code)?.reasonTypeNo ?? '')
            : '',
          reasonCode: code ? `${code} · ${codeName(code)}` : '',
          detail: plate ?? '',
          comment: note
        }
      })
    return ok([...list, ...truck].sort((a, b) => a.at.localeCompare(b.at)))
  })

  router.get('/dispatching/bons/incident-lists', { feature: FEATURE, action: 'read' }, () =>
    ok(incidentLists(db))
  )

  /* « Créer un enlèvement »: a bon for one order, outside any tour (tour id -1 in the guide). */
  router.post('/dispatching/bons/unitary', { feature: FEATURE, action: 'insert' }, (request) => {
    const body = readBody(request)
    const requestNo = readString(body, 'requestNo', { required: true })
    const order = db.deliveryRequests.find(requestNo)
    if (!order) throw invalidField('requestNo')
    const line = (order.lines ?? [])[0]
    const product = db.products.find(line?.productNo ?? order.productNo)
    if (
      !product?.isFuel ||
      (order.deliveryMode !== 'pickup' && order.deliveryMode !== 'pipeline') ||
      order.cancelledAt ||
      order.rejectedAt
    )
      throw unprocessable(DISPATCHING_MESSAGES.bonRequestInvalid)
    const existing = db.unitaryBons
      .all()
      .find((bon) => bon.requestNo === requestNo && bon.status !== 'cancelled')
    if (existing) throw conflict(DISPATCHING_MESSAGES.bonExists, { no: existing.no })
    const max = line?.quantity ?? order.quantity
    // « Quantité à enlever » is set on the line of the order; the whole line when it is empty.
    const quantity =
      readNumber(body, 'quantity', { min: 1, max }) ??
      (line?.pickupQuantity != null ? line.pickupQuantity : max)
    if (!(quantity > 0) || quantity > max)
      throw unprocessable(DISPATCHING_MESSAGES.bonQuantity, { max })
    const no = nextNo(
      db.unitaryBons.all().map((bon) => bon.no),
      'BU',
      6
    )
    const row = stampCreated<UnitaryBonRow>(
      {
        no,
        requestNo,
        mode: order.deliveryMode,
        productNo: product.no,
        quantity,
        depotSiteNo: readString(body, 'depotSiteNo') || 'DEP-ALR',
        vehicleNo: '',
        plate: '',
        driverName: '',
        permit: '',
        carrierName: '',
        bslNo: '',
        bslDate: todayIso(),
        docRef: '000',
        customsRegime: '',
        destination: 'Ville',
        notes: `Enlèvement généré à partir de la commande ${requestNo}`,
        validUntil: order.desiredDate,
        status: 'issued',
        pickedUp: 0,
        volume15: 0,
        temperature: null,
        density: null,
        invoiced: false,
        confirmedAt: null,
        incident: null,
        incidents: []
      },
      request
    )
    db.unitaryBons.insert(row)
    return ok(unitaryApi(db, row))
  })

  /* The truck, the driver and the depot change until the bon is confirmed. Choosing a truck
   * fills its driver, his licence and the carrier. */
  router.patch(
    '/dispatching/bons/unitary/:no',
    { feature: FEATURE, action: 'update' },
    (request) => {
      const row = db.unitaryBons.findOrFail(routeParam(request, 'no'))
      if (row.status !== 'issued') throw conflict(DISPATCHING_MESSAGES.bonClosed)
      const body = readBody(request)
      const next: UnitaryBonRow = { ...row }
      if (body.vehicleNo !== undefined) {
        const vehicleNo = readString(body, 'vehicleNo')
        if (vehicleNo) {
          const vehicle = db.vehicles.find(vehicleNo)
          if (!vehicle) throw invalidField('vehicleNo')
          next.vehicleNo = vehicleNo
          next.plate = vehicle.plate
        } else {
          next.vehicleNo = ''
          next.plate = ''
        }
      }
      for (const field of [
        'plate',
        'driverName',
        'permit',
        'carrierName',
        'bslNo',
        'docRef',
        'customsRegime',
        'destination',
        'vesselName',
        'notes',
        'depotSiteNo'
      ] as const) {
        if (field === 'plate' && body.vehicleNo !== undefined) continue
        if (body[field] !== undefined) next[field] = readString(body, field)
      }
      if (body.validUntil !== undefined) next.validUntil = readDate(body, 'validUntil')
      if (body.bslDate !== undefined) next.bslDate = readDate(body, 'bslDate')
      const blank = (value: unknown) => value === null || value === ''
      for (const [field, label] of [
        ['pickedUp', 'Volume enlevé'],
        ['volume15', 'Volume à 15°C']
      ] as const) {
        if (body[field] !== undefined)
          next[field] = blank(body[field]) ? 0 : toNumber(body[field], label)
      }
      if (body.temperature !== undefined)
        next.temperature = blank(body.temperature)
          ? null
          : toNumber(body.temperature, 'Température')
      if (body.density !== undefined)
        next.density = blank(body.density) ? null : toNumber(body.density, 'Densité')
      db.unitaryBons.update(row.no, { ...next, ...stampModified(request) })
      return ok(unitaryApi(db, db.unitaryBons.findOrFail(row.no)))
    }
  )

  /* The confirmation window asks whether to invoice at the same time. */
  router.post(
    '/dispatching/bons/unitary/:no/confirm',
    { feature: FEATURE, action: 'update' },
    (request) => {
      const row = db.unitaryBons.findOrFail(routeParam(request, 'no'))
      if (row.status !== 'issued') throw conflict(DISPATCHING_MESSAGES.bonClosed)
      if (
        !row.bslNo ||
        !row.plate ||
        !(row.pickedUp > 0) ||
        !(row.volume15 > 0) ||
        row.temperature === null ||
        row.density === null
      )
        throw unprocessable(DISPATCHING_MESSAGES.bonConfirmMissing)
      const invoice = readBody(request).invoice === true
      db.unitaryBons.update(row.no, {
        status: 'confirmed',
        invoiced: invoice,
        confirmedAt: new Date().toISOString(),
        ...stampModified(request)
      })
      return ok(unitaryApi(db, db.unitaryBons.findOrFail(row.no)))
    }
  )

  /* « Signaler un incident » on a bon made for one order: an annulation archives the bon and
   * frees the order for another one; a truck change keeps the bon with its new truck. */
  router.post(
    '/dispatching/bons/unitary/:no/incident',
    { feature: FEATURE, action: 'update' },
    (request) => {
      const row = db.unitaryBons.findOrFail(routeParam(request, 'no'))
      if (row.status !== 'issued') throw conflict(DISPATCHING_MESSAGES.bonClosed)
      const body = readBody(request)
      const lists = incidentLists(db)
      const incidentTypeNo = readString(body, 'incidentTypeNo', { required: true })
      const reasonTypeNo = readString(body, 'reasonTypeNo', { required: true })
      const reasonCodeNo = readString(body, 'reasonCodeNo', { required: true })
      if (!lists.incidentTypes.some((item) => item.no === incidentTypeNo))
        throw invalidField('incidentTypeNo')
      const code = lists.reasonCodes.find((item) => item.no === reasonCodeNo)
      if (!code || code.reasonTypeNo !== reasonTypeNo) throw invalidField('reasonCodeNo')
      const at = new Date().toISOString()
      const by = sessionUser(request).code
      const comment = readString(body, 'comment')
      const next: Partial<UnitaryBonRow> = {}
      let detail = ''
      if (incidentTypeNo === 'INC-TRUCK') {
        const vehicleNo = readString(body, 'vehicleNo', { required: true })
        const vehicle = db.vehicles.find(vehicleNo)
        if (!vehicle) throw invalidField('vehicleNo')
        const found = vehicleCandidate(db, vehicleNo)
        next.vehicleNo = vehicleNo
        next.plate = vehicle.plate
        next.driverName = found.driverName
        next.permit = found.licenceNo
        next.carrierName = found.carrierName
        detail = `${row.plate || '-'} → ${vehicle.plate}`
      } else if (incidentTypeNo === 'INC-CANCEL') {
        if (body.cancelBon !== true) throw unprocessable(DISPATCHING_MESSAGES.bonCancelUnchecked)
        next.status = 'cancelled'
        detail = row.requestNo
      } else {
        throw invalidField('incidentTypeNo')
      }
      const entry = { incidentTypeNo, reasonTypeNo, reasonCodeNo, comment, at, by, detail }
      db.unitaryBons.update(row.no, {
        ...next,
        incident: entry,
        incidents: [...row.incidents, entry],
        ...stampModified(request)
      })
      return ok(unitaryApi(db, db.unitaryBons.findOrFail(row.no)))
    }
  )
}

function unitaryApi(db: MockDatabase, bon: UnitaryBonRow) {
  const request = db.deliveryRequests.find(bon.requestNo)
  const product = db.products.find(bon.productNo)
  return {
    no: bon.no,
    kind: 'unitary' as const,
    tourNo: '',
    depotName: db.sites.find(bon.depotSiteNo)?.name ?? bon.depotSiteNo,
    plate: bon.plate,
    trailerPlate: '',
    driverName: bon.driverName,
    plannedDeparture: null,
    status: bon.status === 'issued' ? ('issued' as const) : bon.status,
    orderStatus: '',
    confirmedAt: bon.confirmedAt,
    documentRef: bon.bslNo,
    litres: bon.quantity,
    products: product?.name ?? bon.productNo,
    stations: [],
    requestNo: bon.requestNo,
    validUntil: bon.validUntil,
    createdAt: bon.createdAt,
    createdBy: bon.createdBy,
    validatedBy: bon.status === 'confirmed' ? bon.modifiedBy : null,
    unitary: {
      vehicleNo: bon.vehicleNo || (db.vehicles.all().find((v) => v.plate === bon.plate)?.no ?? ''),
      productNo: bon.productNo,
      requestNo: bon.requestNo,
      mode: bon.mode,
      recipient: request ? (db.customers.find(request.ordererNo)?.name ?? '') : '',
      depotSiteNo: bon.depotSiteNo,
      permit: bon.permit,
      carrierName: bon.carrierName,
      bslDate: bon.bslDate ?? bon.createdAt.slice(0, 10),
      docRef: bon.docRef,
      customsRegime: bon.customsRegime,
      destination: bon.destination,
      vesselName: bon.vesselName ?? '',
      notes: bon.notes,
      validUntil: bon.validUntil,
      pickedUp: bon.pickedUp,
      volume15: bon.volume15,
      temperature: bon.temperature,
      density: bon.density,
      invoiced: bon.invoiced,
      incident: bon.incident
    }
  }
}
