import type { CollectionDefinition, MockRow } from '../../db/collection'

export type UnitaryBonStatus = 'issued' | 'confirmed' | 'cancelled'

/**
 * A bon made for one fuel order alone, outside any tour: the client collects the product at the
 * depot himself, or it goes through the pipeline. The tour bons come from the tours.
 */
export interface UnitaryBonRow extends MockRow {
  requestNo: string
  mode: 'pickup' | 'pipeline'
  productNo: string
  /** Quantity to pick up, in litres. */
  quantity: number
  depotSiteNo: string
  /** The truck chosen in the « Code camion » field. */
  vehicleNo: string
  plate: string
  driverName: string
  permit: string
  carrierName: string
  /** The depot's own loading slip number (BSL), given at the pickup. */
  bslNo: string
  /** « Date BSL »; absent on a bon stored before it existed (the day of creation then). */
  bslDate?: string | null
  /** Number of the provisional document. */
  docRef: string
  customsRegime: string
  destination: string
  /** « Nom du bateau » of the bon; absent on a bon stored before it existed. */
  vesselName?: string
  notes: string
  validUntil: string | null
  status: UnitaryBonStatus
  pickedUp: number
  volume15: number
  temperature: number | null
  density: number | null
  invoiced: boolean
  confirmedAt: string | null
  incident: BonIncident | null
  /** Every incident reported on the bon, oldest first. */
  incidents: BonIncident[]
}

export interface BonIncident {
  incidentTypeNo: string
  reasonTypeNo: string
  reasonCodeNo: string
  comment: string
  at: string
  by: string
  detail: string
}

export const unitaryBonsCollection: CollectionDefinition<UnitaryBonRow> = {
  name: 'dispatching-unitary-bons',
  seed: () => [],
  dateFields: ['validUntil']
}
