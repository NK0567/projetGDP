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
  /** What happened on the tour: who loaded which compartment, who changed the status (meeting of 14 December). */
  events?: TourEventRow[]
}

export interface TourEventRow {
  at: string
  by: string
  kind: 'created' | 'updated' | 'loaded' | 'emptied' | 'dispatched' | 'reopened' | 'validated'
  /** The truck and compartment concerned, and what it holds after the change. */
  plate?: string
  compartmentNo?: number
  content?: string
}

export const toursCollection: CollectionDefinition<TourRow> = {
  name: 'dispatching-tours',
  /* One tour in draft so the screen is not empty: open it, run the automatic proposal, validate. */
  seed: () => [
    {
      no: 'TOU-0001',
      description: 'Nouvelle tournée, à préparer',
      depotSiteNo: 'DEP-ALR',
      loadingDate: '2026-09-06',
      validUntil: '2026-09-08',
      region: 'Analamanga',
      status: 'pending',
      validatedAt: null,
      requestNos: [],
      vehicles: [],
      plan: [],
      ...seedAudit
    }
  ],
  dateFields: ['loadingDate', 'validUntil']
}
