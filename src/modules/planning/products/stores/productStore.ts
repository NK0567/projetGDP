import { defineStore } from 'pinia'
import { ref } from 'vue'
import { useCrudState } from '@/core/factories'
import { fuelScopeFilters, type FuelScope } from '@/modules/dispatching/shared/fuelScope'
import { productService } from '../services/productService'
import type { ProductApi, ProductSearchColumn } from '../types/product.types'

export const useProductStore = defineStore('planning-product', () => {
  /** Transport lists the goods, Dispatching lists the fuel. */
  const scope = ref<FuelScope>('goods')
  const crud = useCrudState<ProductApi, ProductSearchColumn>({
    persistKey: 'planning-product',
    service: productService,
    defaultSearchColumn: 'no,name,family',
    entityLabelKey: 'planning.products.title',
    defaultSortBy: 'no',
    getListFilters: () => fuelScopeFilters(scope.value)
  })

  return { ...crud, scope }
})
