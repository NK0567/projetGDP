import { defineStore } from 'pinia'
import { useCrudState } from '@/core/factories'
import { tourService } from '../services/tourService'
import type { TourApi, TourSearchColumn } from '../types/tour.types'

export const useTourStore = defineStore('dispatching-tour', () =>
  useCrudState<TourApi, TourSearchColumn>({
    persistKey: 'dispatching-tour',
    service: tourService,
    defaultSearchColumn: 'no,description,depotName,plates',
    entityLabelKey: 'dispatching.tour.title',
    defaultSortBy: 'statusRank'
  })
)
