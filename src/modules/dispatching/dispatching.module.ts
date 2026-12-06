import { ClipboardCheck, Fuel, Inbox, Layers, Route } from '@lucide/vue'
import { registerFeatureRoutes } from '@/core/navigation/featureRoutes'
import { registerModuleMenu } from '@/core/navigation/moduleRegistry'

/** Right after Transport (50) in the module bar. */
const DISPATCHING_MENU_ORDER = 55

/**
 * Dispatching owns the fuel deliveries: tours, pickup and delivery bons, fuel orders, fuel
 * products and their compatibilities. Drivers, carriers and vehicles stay shared referentials.
 */
export function registerDispatchingModule(): void {
  registerFeatureRoutes({
    DISPATCHTOUR: { to: '/dispatching/tours', menuKey: 'dispatchTour' },
    DISPATCHBON: { to: '/dispatching/bons', menuKey: 'dispatchBon' },
    FUELREQUEST: { to: '/dispatching/delivery-requests', menuKey: 'fuelRequest' },
    FUELPRODUCT: { to: '/dispatching/products', menuKey: 'fuelProduct' },
    PRODUCTCOMPATIBILITY: {
      to: '/dispatching/product-compatibilities',
      menuKey: 'productCompatibility'
    }
  })

  registerModuleMenu(
    {
      labelKey: 'nav.dispatching',
      order: DISPATCHING_MENU_ORDER,
      subItems: [
        {
          labelKey: 'nav.fuelRequests',
          to: '/dispatching/delivery-requests',
          group: 'nav.group.orders',
          icon: Inbox,
          menuKey: 'fuelRequest'
        },
        {
          labelKey: 'nav.dispatchTours',
          to: '/dispatching/tours',
          group: 'nav.group.dispatch',
          icon: Route,
          menuKey: 'dispatchTour'
        },
        {
          labelKey: 'nav.dispatchBons',
          to: '/dispatching/bons',
          group: 'nav.group.dispatch',
          icon: ClipboardCheck,
          menuKey: 'dispatchBon'
        },
        {
          labelKey: 'nav.fuelProducts',
          to: '/dispatching/products',
          group: 'nav.group.setup',
          icon: Fuel,
          menuKey: 'fuelProduct'
        },
        {
          labelKey: 'nav.productCompatibilities',
          to: '/dispatching/product-compatibilities',
          group: 'nav.group.setup',
          icon: Layers,
          menuKey: 'productCompatibility'
        }
      ]
    },
    { settingsGroup: 'nav.group.refDispatching' }
  )
}
