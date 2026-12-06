import { defineStore } from 'pinia'
import { useCrudState } from '@/core/factories'
import { bonService } from '../services/bonService'
import type { BonApi, BonSearchColumn } from '../types/bon.types'

export const useBonStore = defineStore('dispatching-bon', () =>
  useCrudState<BonApi, BonSearchColumn>({
    persistKey: 'dispatching-bon',
    service: bonService,
    defaultSearchColumn: 'no,tourNo,plate,driverName,products',
    entityLabelKey: 'dispatching.bon.title',
    defaultSortBy: 'no',
    defaultSortDirection: 'DESC'
  })
)
