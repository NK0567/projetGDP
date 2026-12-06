/**
 * What the two paper documents of a bon need (GU Logistique Livraison, « Impression des bons
 * d'enlèvement et de livraison »): the bon d'enlèvement (BE) and the bon de livraison PBL et FO
 * (BL). Both carry the number of the bon; the BL has one sheet for each order the bon delivers.
 */
export interface PrintProductApi {
  name: string
  code: string
  litres: number
}

export interface PrintCompartmentApi {
  /** 0 when the truck has no compartments: one space. */
  no: number
  volumeL: number | null
  /** The short code of the product (GO, SC, PL, FO). */
  product: string
}

/** One order delivered by the bon: a sheet of the BL. */
export interface PrintDeliveryApi {
  orderNo: string
  clientNo: string
  clientName: string
  deliveryPoint: string
  products: PrintProductApi[]
  compartments: PrintCompartmentApi[]
}

export interface BonPrintApi {
  no: string
  tourNo: string
  /** « Activité » and « Agence » of the header: the depot code and its town. */
  activity: string
  agency: string
  date: string
  validUntil: string | null
  depotNo: string
  depotName: string
  destination: string
  vesselName: string
  /** « R.D. » of the BE: the customs regime of the bon. */
  customsRegime: string
  deliveryMode: string
  carrier: string
  driverName: string
  permit: string
  plate: string
  preparedBy: string
  preparedAt: string | null
  authorizedBy: string
  authorizedAt: string | null
  products: PrintProductApi[]
  compartments: PrintCompartmentApi[]
  /** Every fuel of the company, with 0 when the bon does not carry it (the totals of the BE). */
  totals: { name: string; litres: number }[]
  deliveries: PrintDeliveryApi[]
}
