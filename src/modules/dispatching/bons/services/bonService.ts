import { createCrudService } from '@/core/factories'
import { bonApi } from '../api/bonApi'
import type { BonApi, BonSearchColumn } from '../types/bon.types'

export const bonService = createCrudService<BonApi, BonSearchColumn>(bonApi)
