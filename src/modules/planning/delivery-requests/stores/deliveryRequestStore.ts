import { defineStore } from 'pinia'
import { ref } from 'vue'
import { useCrudState } from '@/core/factories'
import { fuelScopeFilters, type FuelScope } from '@/modules/dispatching/shared/fuelScope'
import { deliveryRequestService } from '../services/deliveryRequestService'
import type {
  DeliveryRequestApi,
  DeliveryRequestSearchColumn
} from '../types/deliveryRequest.types'

export const useDeliveryRequestStore = defineStore('planning-delivery-request', () => {
  /** Transport lists the goods, Dispatching lists the fuel. */
  const scope = ref<FuelScope>('goods')
  const crud = useCrudState<DeliveryRequestApi, DeliveryRequestSearchColumn>({
    persistKey: 'planning-delivery-request',
    service: deliveryRequestService,
    defaultSearchColumn: 'no,ordererName,deliveryPointName,externalReference',
    entityLabelKey: 'planning.deliveryRequests.title',
    defaultSortBy: 'no',
    getListFilters: () => fuelScopeFilters(scope.value)
  })

  return { ...crud, scope }
})
