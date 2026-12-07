import { fuelShortCode } from '@/modules/dispatching/print/domain/productCodes'
import type {
  BonPrintApi,
  PrintCompartmentApi,
  PrintDeliveryApi,
  PrintProductApi
} from '@/modules/dispatching/print/types/print.types'
import type { MockDatabase } from '../../db/database'
import type { MockRouter } from '../../http/router'
import { ok } from '../../http/responses'
import { vehicleCandidate } from '../planning/pickup'
import { transportOrdersApi } from '../planning/transportOrders'

const FEATURE = 'DISPATCHBON'

const day = (value: string | null | undefined) => (value ? value.slice(0, 10) : null)

/**
 * The data of the two paper documents of the bons (GU Logistique Livraison, « Impression des bons
 * d'enlèvement et de livraison »): the report of Business Central takes the bons of a tour, or
 * one bon with « N° Bon », and prints them. The BE and the BL carry the number of the bon.
 */
export function registerPrintHandlers(router: MockRouter, db: MockDatabase): void {
  const fuels = () => db.products.all().filter((product) => product.isFuel)
  const productOf = (productNo: string, litres: number): PrintProductApi => {
    const product = db.products.find(productNo)
    return { name: product?.name ?? productNo, code: productNo, litres }
  }
  const sum = (items: PrintProductApi[]) => {
    const byProduct = new Map<string, PrintProductApi>()
    for (const item of items) {
      const kept = byProduct.get(item.code)
      if (kept) kept.litres += item.litres
      else byProduct.set(item.code, { ...item })
    }
    return [...byProduct.values()]
  }
  const totalsOf = (items: PrintProductApi[]) =>
    fuels().map((product) => ({
      name: product.name,
      litres: items.filter((item) => item.code === product.no).reduce((n, i) => n + i.litres, 0)
    }))
  const shortOf = (productNo: string) =>
    fuelShortCode(db.products.find(productNo)?.name ?? productNo)

  const header = (site: ReturnType<typeof db.sites.find>) => ({
    activity: site?.no ?? '',
    agency: (site?.city ?? '').toUpperCase(),
    depotNo: site?.no ?? '',
    depotName: (site?.name ?? '').toUpperCase()
  })

  const tourBons = (tourNo: string, only: string): BonPrintApi[] => {
    const tour = db.tours.find(tourNo)
    if (!tour || tour.status !== 'validated') return []
    const orders = transportOrdersApi(db)
    return tour.vehicles.flatMap((vehicle) => {
      if (!vehicle.orderNo || (only && vehicle.orderNo !== only)) return []
      const row = db.transportOrders.find(vehicle.orderNo)
      const order = orders.find((item) => item.no === vehicle.orderNo)
      if (!row || !order) return []
      const truckNo = (row.tripNo ? db.trips.find(row.tripNo)?.vehicleNo : '') || vehicle.vehicleNo
      const truck = vehicleCandidate(db, truckNo)
      const site = db.sites.find(tour.depotSiteNo)
      const uses = order.compartmentPlan?.uses ?? []
      const lineProduct = (lineNo: number) => order.lines.find((line) => line.lineNo === lineNo)
      const compartmentsOf = (lineNos: number[] | null): PrintCompartmentApi[] =>
        uses
          .filter((use) =>
            use.lines.some((item) => lineNos === null || lineNos.includes(item.lineNo))
          )
          .map((use) => {
            const first = use.lines.find(
              (item) => lineNos === null || lineNos.includes(item.lineNo)
            )!
            return {
              no: use.no,
              volumeL: use.lines
                .filter((item) => lineNos === null || lineNos.includes(item.lineNo))
                .reduce((n, item) => n + item.volumeL, 0),
              product: shortOf(lineProduct(first.lineNo)?.productNo ?? '')
            }
          })
      const products = sum(order.lines.map((line) => productOf(line.productNo, line.quantity)))
      const requestNos = [...new Set(order.lines.map((line) => line.deliveryRequestNo ?? ''))]
      const deliveries: PrintDeliveryApi[] = requestNos.map((requestNo) => {
        const lines = order.lines.filter((line) => (line.deliveryRequestNo ?? '') === requestNo)
        const request = db.deliveryRequests.find(requestNo)
        const customer = request ? db.customers.find(request.ordererNo) : undefined
        const lineNos = lines.map((line) => line.lineNo)
        const mine = compartmentsOf(lineNos)
        return {
          orderNo: requestNo,
          clientNo: customer?.no ?? '',
          clientName: customer?.name ?? lines[0]?.recipientName ?? '',
          deliveryPoint: lines[0]?.deliveryPointName ?? '',
          products: sum(lines.map((line) => productOf(line.productNo, line.quantity))),
          compartments: mine.length
            ? mine
            : lines.map((line) => ({
                no: 0,
                volumeL: line.quantity,
                product: shortOf(line.productNo)
              }))
        }
      })
      return [
        {
          no: row.no,
          tourNo: tour.no,
          ...header(site),
          date: day(tour.loadingDate) ?? '',
          validUntil: day(tour.validUntil),
          destination: '',
          vesselName: '',
          customsRegime: '',
          deliveryMode: 'TRP',
          carrier: truck.carrierName,
          driverName: order.means === 'carrier' ? order.carrierDriverName : truck.driverName,
          permit: truck.licenceNo,
          plate: truck.plate,
          preparedBy: tour.createdBy,
          preparedAt: day(tour.createdAt),
          authorizedBy: tour.validatedBy ?? '',
          authorizedAt: day(tour.validatedAt),
          products,
          compartments: compartmentsOf(null),
          totals: totalsOf(products),
          deliveries
        }
      ]
    })
  }

  const unitaryBon = (no: string): BonPrintApi[] => {
    const bon = db.unitaryBons.find(no)
    if (!bon || bon.status === 'cancelled') return []
    const request = db.deliveryRequests.find(bon.requestNo)
    const customer = request ? db.customers.find(request.ordererNo) : undefined
    const site = db.sites.find(bon.depotSiteNo)
    const products = [productOf(bon.productNo, bon.quantity)]
    const loaded: PrintCompartmentApi[] = []
    return [
      {
        no: bon.no,
        tourNo: '',
        ...header(site),
        date: day(bon.createdAt) ?? '',
        validUntil: day(bon.validUntil),
        destination: bon.destination,
        vesselName: bon.vesselName ?? '',
        customsRegime: bon.customsRegime,
        deliveryMode: bon.mode === 'pickup' ? 'ENL' : 'Pipeline',
        carrier: bon.carrierName,
        driverName: bon.driverName,
        permit: bon.permit,
        plate: bon.plate,
        preparedBy: bon.createdBy,
        preparedAt: day(bon.createdAt),
        authorizedBy: bon.status === 'confirmed' ? bon.modifiedBy : '',
        authorizedAt: bon.status === 'confirmed' ? day(bon.confirmedAt) : null,
        products,
        compartments: loaded,
        totals: totalsOf(products),
        deliveries: [
          {
            orderNo: bon.requestNo,
            clientNo: customer?.no ?? '',
            clientName: customer?.name ?? '',
            deliveryPoint: '',
            products,
            compartments: [{ no: 0, volumeL: bon.quantity, product: shortOf(bon.productNo) }]
          }
        ]
      }
    ]
  }

  /* « Imprimer BEs » and « Imprimer BLs » of a tour, or one bon: ID tournée and N° Bon filter. */
  router.get('/dispatching/bons/print', { feature: FEATURE, action: 'read' }, (request) => {
    const tourNo = String(request.query?.tourNo ?? '').trim()
    const no = String(request.query?.no ?? '').trim()
    const result: BonPrintApi[] = []
    if (tourNo) result.push(...tourBons(tourNo, no))
    else if (no) {
      const unitary = unitaryBon(no)
      if (unitary.length) result.push(...unitary)
      else {
        const tour = db.tours
          .all()
          .find((item) => item.vehicles.some((vehicle) => vehicle.orderNo === no))
        if (tour) result.push(...tourBons(tour.no, no))
      }
    }
    return ok(result)
  })
}
