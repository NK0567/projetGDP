/**
 * The incident type of an operation is not chosen by the user: cancelling a bon is an
 * « Annulation » and deviating it a « Déviation » (GU Logistique Livraison, 2.4.3 and 2.4.4).
 * The administrator keeps the list of types in the planning settings under these codes.
 */
export const INCIDENT_CANCEL = 'INC-CANCEL'
export const INCIDENT_DEVIATION = 'INC-DEVIATION'
export const INCIDENT_TRUCK = 'INC-TRUCK'

export function incidentTypeFor(
  kind: 'cancel' | 'deviate',
  types: readonly { no: string }[]
): string {
  const wanted = kind === 'cancel' ? INCIDENT_CANCEL : INCIDENT_DEVIATION
  return types.find((item) => item.no === wanted)?.no ?? types[0]?.no ?? wanted
}
