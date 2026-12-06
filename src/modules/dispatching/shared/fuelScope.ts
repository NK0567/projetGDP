import type { ListFilter } from '@/core/types/crud.types'

/**
 * Which side of the business a list shows. Transport keeps the classic goods, Dispatching keeps
 * the fuel. The two sides share the same screens, each page sets its scope before the list loads.
 */
export type FuelScope = 'all' | 'fuel' | 'goods'

/**
 * How a fuel order is delivered. The tour (GDP carrier) is planned in Dispatching; a pickup by
 * the client and a pipeline delivery are handled one order at a time through a unitary bon;
 * consumption is automatic and triggered by the invoicing.
 */
export const FUEL_DELIVERY_MODES = ['tour', 'pickup', 'pipeline', 'consumption'] as const
export type FuelDeliveryMode = (typeof FUEL_DELIVERY_MODES)[number]

export function fuelScopeFilters(scope: FuelScope): ListFilter[] {
  if (scope === 'all') return []
  return [{ field: 'isFuel', valueType: 'boolean', value: scope === 'fuel', operator: '=' }]
}
