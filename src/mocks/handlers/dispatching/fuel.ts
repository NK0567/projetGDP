import type { MockDatabase } from '../../db/database'

/** The order carries a fuel product: it belongs to Dispatching, never to classic Transport. */
export function isFuelOrder(
  db: MockDatabase,
  order: { lines: readonly { productNo: string }[] }
): boolean {
  return order.lines.some((line) => db.products.find(line.productNo)?.isFuel === true)
}

/** What Transport handles: every order without fuel (classic articles, lubricants included). */
export function classicOrders(db: MockDatabase) {
  return db.transportOrders.all().filter((order) => !isFuelOrder(db, order))
}
