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
      description: 'Grande tournée Analamanga, gazole, super et pétrole',
      depotSiteNo: 'DEP-ALR',
      loadingDate: '2026-09-06',
      validUntil: '2026-09-08',
      region: 'Analamanga',
      status: 'pending',
      validatedAt: null,
      requestNos: [
        'DL-2026-0020',
        'DL-2026-0021',
        ...[33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46].map(
          (index) => `DL-2026-${String(index).padStart(4, '0')}`
        )
      ],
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
        },
        {
          vehicleNo: 'VEH-010',
          trailerNo: 'VEH-025',
          driverNo: 'UCT-010',
          routeTemplateNo: 'TNR-ATS',
          departureTime: '07:00'
        },
        {
          vehicleNo: 'VEH-003',
          trailerNo: 'VEH-026',
          driverNo: 'UCT-011',
          routeTemplateNo: 'TNR-ATS',
          departureTime: '07:30'
        }
      ],
      plan: [],
      ...seedAudit
    }
  ],
  dateFields: ['loadingDate', 'validUntil']
}
