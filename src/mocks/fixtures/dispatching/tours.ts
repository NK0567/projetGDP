import type { CollectionDefinition, MockRow } from '../../db/collection'
import { seedAudit } from '../seedAudit'
import type {
  PlanEntry,
  TourStoredStatus,
  TourVehicleInput
} from '@/modules/dispatching/tours/types/tour.types'

/** A fuel tour: several trucks loaded at one depot and shared between fuel orders. */
export interface TourRow extends MockRow {
  description?: string
  depotSiteNo: string
  loadingDate: string
  validUntil: string | null
  region: string
  status: TourStoredStatus
  /** Set by the « Dispatcher » button (meeting of 7 December): saving a plan does not dispatch. */
  dispatched?: boolean
  validatedAt?: string | null
  /** The user who validated the tour: « autorisé par » on the pickup note. */
  validatedBy?: string | null
  requestNos: string[]
  /** The orders ticked « Pompe »: they must be delivered with a truck that has a pump. */
  pumpRequestNos?: string[]
  vehicles: TourVehicleInput[]
  plan: PlanEntry[]
}

export const toursCollection: CollectionDefinition<TourRow> = {
  name: 'dispatching-tours',
  /* One tour in draft so the screen is not empty: open it, run the automatic proposal, validate. */
  seed: () => [
    {
      no: 'TOU-0001',
      description: 'Stations Alarobia, gazole et super',
      depotSiteNo: 'DEP-ALR',
      loadingDate: '2026-09-06',
      validUntil: '2026-09-08',
      region: 'Analamanga',
      status: 'pending',
      validatedAt: null,
      requestNos: ['DL-2026-0020', 'DL-2026-0021'],
      vehicles: [
        {
          vehicleNo: 'VEH-004',
          trailerNo: 'VEH-021',
          driverNo: 'UCT-013',
          routeTemplateNo: 'TNR-ATS',
          departureTime: '06:00'
        },
        {
          vehicleNo: 'VEH-006',
          trailerNo: 'VEH-023',
          driverNo: 'UCT-015',
          routeTemplateNo: 'TNR-ATS',
          departureTime: '06:30'
        }
      ],
      plan: [],
      ...seedAudit
    }
  ],
  dateFields: ['loadingDate', 'validUntil']
}
