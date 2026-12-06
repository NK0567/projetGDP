/**
 * The short code of a fuel as the guide writes it on the lists and the paper documents:
 * GO (gas-oil), SC (super carburant), PL (pétrole lampant), FO (fuel oil).
 */
export function fuelShortCode(name: string): string {
  const key = name.toLowerCase()
  if (key.includes('gazole') || key.includes('gas')) return 'GO'
  if (key.includes('essence') || key.includes('super')) return 'SC'
  if (key.includes('lampant')) return 'PL'
  if (key.includes('fuel')) return 'FO'
  return name.slice(0, 2).toUpperCase()
}
