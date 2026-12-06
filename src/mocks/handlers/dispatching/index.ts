import type { MockDatabase } from '../../db/database'
import type { MockRouter } from '../../http/router'
import { registerBonHandlers } from './bons'
import { registerDispatchingSettingsHandlers } from './settings'
import { registerPrintHandlers } from './print'
import { registerTourHandlers } from './tours'

export function registerDispatchingHandlers(router: MockRouter, db: MockDatabase): void {
  registerTourHandlers(router, db)
  registerBonHandlers(router, db)
  registerPrintHandlers(router, db)
  registerDispatchingSettingsHandlers(router, db)
}
