import { createCrudService } from '@/core/factories'
import { tourApi } from '../api/tourApi'
import type { PlanEntry, TourApi, TourSearchColumn } from '../types/tour.types'

export const tourService = {
  ...createCrudService<TourApi, TourSearchColumn>(tourApi),
  options: tourApi.options,
  validate: tourApi.validate,
  dispatch: tourApi.dispatch,
  review: tourApi.review,
  propose: tourApi.propose,
  savePlan: (no: string, entries: PlanEntry[], dryRun = false) =>
    tourApi.savePlan(no, entries, dryRun)
}
