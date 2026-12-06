import { defineStore } from 'pinia'
import { ref } from 'vue'
import { useCrudState } from '@/core/factories'
import { fuelScopeFilters, type FuelScope } from '@/modules/dispatching/shared/fuelScope'
import { transportOrderService } from '../services/transportOrderService'
import type { TransportOrderApi, TransportOrderSearchColumn } from '../types/transportOrder.types'

export const useTransportOrderStore = defineStore('planning-transport-order', () => {
  /** Transport lists the goods, Dispatching lists the fuel. */
  const scope = ref<FuelScope>('goods')
  const crud = useCrudState<TransportOrderApi, TransportOrderSearchColumn>({
    persistKey: 'planning-transport-order',
    service: transportOrderService,
    defaultSearchColumn: 'no,routeName,recipientSummary,carrierName,tripNo',
    entityLabelKey: 'planning.transportOrders.title',
    defaultSortBy: 'no',
    getListFilters: () => fuelScopeFilters(scope.value)
  })

  return { ...crud, scope }
})
