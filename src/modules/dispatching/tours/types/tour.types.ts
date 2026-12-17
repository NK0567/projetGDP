/**
 * Preparing the loading of several vehicles from one depot (TRS01-US20): its date, its
 * validity date, its region and its orders, shared between the chosen vehicles compartment by
 * compartment (TRS01-US22). A new preparation is pending.
 */
export type TourStoredStatus = 'pending' | 'validated'

/**
 * What the dispatcher sees: a tour is « en saisie » until a plan is saved, « dispatchée » once
 * a plan is saved, « validée » when the plan is frozen and the pickup notes are issued, then
 * « confirmée » when the depot has confirmed every pickup.
 */
export type TourStatus = 'entry' | 'dispatched' | 'validated' | 'confirmed'

export interface TourVehicleInput {
  vehicleNo: string
  trailerNo: string | null
  driverNo: string | null
  /** The route type and the departure hour the order of this vehicle will follow. */
  routeTemplateNo?: string | null
  departureTime?: string
  /** The transport order made at validation (TRS01-US23). */
  orderNo?: string | null
}

export interface PlanEntry {
  vehicleNo: string
  compartmentNo: number
  requestNo: string
  requestLineNo: number
  quantity: number
}

export type TourIssue = (
  | { code: 'overCapacity'; quantityL: number; capacityL: number }
  | {
      code: 'compartmentRule'
      plate: string
      compartmentNo: number
      rule: 'fullFill' | 'oneCustomer'
      usedL?: number
      volumeL?: number | null
    }
  | { code: 'equipmentMissing'; plate: string; point: string; equipment: 'pump' | 'vehicleType' }
  | { code: 'unplaced'; requestNo: string; product: string; quantity: number; unit: string }
) & { detail?: string }

export interface TourCompartmentApi {
  no: number
  volumeL: number | null
  families: string[]
  content: string
  fullFill: boolean
  usedL: number
}

export interface TourVehicleApi extends TourVehicleInput {
  plate: string
  trailerPlate: string
  driverName: string
  capacityL: number | null
  compartments: TourCompartmentApi[]
}

export interface TourRequestLineApi {
  requestNo: string
  requestLineNo: number
  ordererNo: string
  recipientName: string
  deliveryPointNo: string
  deliveryPointName: string
  region: string
  desiredDate: string
  productNo: string
  productName: string
  unit: string
  quantity: number
  placed: number
}

/** One step of the verification before the plan is validated. */
export interface TourCheck {
  code: string
  ok: boolean
  detail: string
}

export interface TourApi {
  no: string
  description: string
  depotSiteNo: string
  depotName: string
  loadingDate: string
  validUntil: string | null
  region: string
  status: TourStatus
  validatedAt: string | null
  validatedBy?: string | null
  requestNos: string[]
  /** The orders ticked « Pompe »: delivered with a truck that has a pump. */
  pumpRequestNos?: string[]
  vehicles: TourVehicleApi[]
  requestLines: TourRequestLineApi[]
  plan: PlanEntry[]
  /** Totals asked by TRS01-US20: what is to deliver, against the capacity of the vehicles. */
  totals: { byUnit: { unit: string; quantity: number }[]; quantityL: number; capacityL: number }
  issues: TourIssue[]
  checks: TourCheck[]
  /** Flat columns of the list. */
  vehicleCount?: number
  requestCount?: number
  quantityL?: number
  capacityL?: number
  plates?: string
  events: TourEventApi[]
  createdAt: string
  createdBy: string
  modifiedAt: string
  modifiedBy: string
}

export type TourEventKind =
  | 'created'
  | 'updated'
  | 'loaded'
  | 'emptied'
  | 'dispatched'
  | 'reopened'
  | 'validated'

/** One line of the history of a tour: who did what, and when. */
export interface TourEventApi {
  at: string
  by: string
  kind: TourEventKind
  detail: string
}

export interface TourOptionsApi {
  depots: { no: string; name: string; region: string }[]
  regions: string[]
  requests: {
    no: string
    ordererNo: string
    recipientName: string
    deliveryPointNo: string
    deliveryPointName: string
    region: string
    desiredDate: string
    /** Litres left to load: what the vehicles are chosen against. */
    quantityL: number
    /** « En attente », or « Planifiée » when another tour already carries a part. */
    status: 'pending' | 'planned'
    summary: string
    /** What is left to load of each product line, in litres: what the compartments are matched to. */
    lines: { family: string; litres: number }[]
  }[]
  vehicles: {
    no: string
    plate: string
    typeName: string
    carriesGoods: boolean
    motorized: boolean
    /** The trailer coupled to a tractor, brought with it when it is chosen. */
    tanker: boolean
    coupledTrailerNo: string | null
    /** The driver assigned to the vehicle, brought with it when it is chosen. */
    assignedDriverNo: string | null
    /** Litres the vehicle loads with its coupled tanker. */
    capacityL: number
    /** Its compartments, with its coupled tanker for a tractor: the vehicles are offered by fit. */
    compartments: { volumeL: number; families: string[] }[]
  }[]
  drivers: { no: string; name: string }[]
  routes: { no: string; name: string }[]
}

export type TourSearchColumn =
  | 'no,description,depotName,plates'
  | 'no'
  | 'description'
  | 'depotName'
  | 'plates'
