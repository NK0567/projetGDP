export type BonStatus = 'issued' | 'sent' | 'confirmed' | 'cancelled'
export type BonKind = 'tour' | 'unitary'

export interface BonStationApi {
  [key: string]: unknown
}

export interface UnitaryBonApi {
  vehicleNo: string
  productNo: string
  requestNo: string
  mode: 'pickup' | 'pipeline'
  recipient: string
  depotSiteNo: string
  permit: string
  carrierName: string
  bslDate?: string | null
  docRef: string
  customsRegime: string
  destination: string
  vesselName: string
  notes: string
  validUntil: string | null
  pickedUp: number
  volume15: number
  temperature: number | null
  density: number | null
  densityMin?: number | null
  densityMax?: number | null
  invoiced: boolean
  incident: {
    incidentTypeNo: string
    reasonTypeNo: string
    reasonCodeNo: string
    comment: string
    at: string
  } | null
}

/** A dispatching bon: the pickup note of one truck of a tour, or a bon made for one order. */
export interface BonApi {
  no: string
  kind: BonKind
  /** Empty for a bon outside a tour. */
  tourNo: string
  depotName: string
  plate: string
  trailerPlate: string
  driverName: string
  plannedDeparture: string | null
  status: BonStatus
  orderStatus: string
  confirmedAt: string | null
  /** The BSL number given by the depot at pickup. */
  documentRef: string
  litres: number
  products: string
  stations: BonStationApi[]
  /** The numbers of the orders carried, separated by spaces. */
  requestNo: string
  /** The depot of the pickup. */
  depotSiteNo?: string
  /** « Date de validité »: the one of the tour, or of the bon made for one order. */
  validUntil?: string | null
  createdAt?: string
  createdBy?: string
  /** Who validated the tour (tour bon) or confirmed the bon (bon made for one order). */
  validatedBy?: string | null
  unitary: UnitaryBonApi | null
}

export interface BonCandidateApi {
  requestNo: string
  mode: 'pickup' | 'pipeline'
  recipient: string
  productName: string
  quantity: number
}

export interface UnitaryBonInput {
  vehicleNo?: string
  driverName?: string
  permit?: string
  carrierName?: string
  bslNo?: string
  bslDate?: string | null
  docRef?: string
  customsRegime?: string
  destination?: string
  vesselName?: string
  validUntil?: string | null
  notes?: string
  pickedUp?: number
  volume15?: number
  temperature?: number | null
  density?: number | null
}

export interface IncidentInput {
  incidentTypeNo: string
  reasonTypeNo: string
  reasonCodeNo: string
  comment: string
  /** « Annuler le bon »: ticked for an annulation. */
  cancelBon?: boolean
  /** « Nouveau camion » of a truck change. */
  vehicleNo?: string
}

/** One line of the « Incidents » of a bon. */
export interface BonIncidentApi {
  no: string
  at: string
  by: string
  incidentType: string
  reasonType: string
  reasonCode: string
  detail: string
  comment: string
}

/** What choosing a truck fills in: its driver, his licence and the carrier. */
export interface TruckInfoApi {
  vehicleNo: string
  plate: string
  trailerNo: string | null
  driverNo: string | null
  driverName: string
  licenceNo: string
  carrierName: string
}

export interface IncidentLists {
  incidentTypes: { no: string; name: string }[]
  reasonTypes: { no: string; name: string }[]
  reasonCodes: { no: string; name: string; reasonTypeNo: string }[]
}

export type BonSearchColumn =
  | 'no,tourNo,plate,driverName,products'
  | 'no'
  | 'tourNo'
  | 'plate'
  | 'driverName'
  | 'products'
